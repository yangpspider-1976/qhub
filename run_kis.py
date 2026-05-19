"""
run_kis.py  ─  한국투자증권 KIS OpenAPI 자동매매 서버
================================================================
사용법:  python run_kis.py
• 브라우저가 자동으로 열립니다 → http://127.0.0.1:8899
• ⚙️ API 설정 탭에 AppKey / AppSecret / 계좌번호 입력 후 저장
• 📊 대시보드에서 시장 선택 후 ▶ 시작

의존성:
  pip install requests
================================================================
"""

import json, os, sys, threading, time, math, logging, queue, webbrowser
from datetime import datetime, timedelta
from pathlib import Path
from http.server import BaseHTTPRequestHandler, HTTPServer
import requests

# ── 설정 파일 ────────────────────────────────────────────────────
SETTINGS_FILE = Path("kis_settings.json")
LOG_Q         = queue.Queue(maxsize=1000)

TRADE_STATE = {
    "running"     : False,
    "market"      : "KR",          # "KR" | "US"
    "positions"   : {},             # code → {name,qty,buy_price,pnl_pct,currency}
    "daily_pnl"   : 0.0,
    "trade_count" : 0,
    "balance"     : 0.0,
    "log"         : [],
    "token"       : None,
    "token_exp"   : None,
    "status_msg"  : "",        # UI 표시용 현재 상태 메시지
}
_trader_thread = None


# ══════════════════════════════════════════════════════════════════
# 설정 관리
# ══════════════════════════════════════════════════════════════════
DEFAULT_SETTINGS = {
    "appkey"        : "",
    "appsecret"     : "",
    "account_no"    : "",       # 앞 8자리
    "account_cd"    : "01",     # 계좌상품코드 (보통 01)
    "is_paper"      : True,     # True=모의투자, False=실전
    "market"        : "KR",
    # 전략
    "vol_ratio"     : 3.0,
    "price_pct"     : 2.0,
    "budget_pct"    : 10,
    "max_pos"       : 3,
    "tp_pct"        : 1.0,
    "sl_pct"        : 1.0,
    "dloss_pct"     : 3.0,
    "trail"         : False,
    "trail_gap"     : 1.5,
    # 전략 목록 (id → active)
    "strategies"    : {
        "momentum": True, "rsi": False, "bollinger": False,
        "ma_cross": False, "vwap": False, "gap": False,
    },
    # 선택 종목 (사용자가 직접 고른 종목)
    "selected_stocks_kr": [],
    "selected_stocks_us": [],
    # 알림
    "tg_token"      : "",
    "tg_chat"       : "",
}

def load_cfg():
    if SETTINGS_FILE.exists():
        try:
            d = json.loads(SETTINGS_FILE.read_text("utf-8"))
            return {**DEFAULT_SETTINGS, **d}
        except Exception:
            pass
    return dict(DEFAULT_SETTINGS)

def save_cfg(data: dict):
    SETTINGS_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), "utf-8")


# ══════════════════════════════════════════════════════════════════
# KIS REST API
# ══════════════════════════════════════════════════════════════════
class KisAPI:
    """한국투자증권 REST API 래퍼"""

    REAL_BASE  = "https://openapi.koreainvestment.com:9443"
    PAPER_BASE = "https://openapivts.koreainvestment.com:29443"

    def __init__(self, appkey: str, appsecret: str, account_no: str,
                 account_cd: str = "01", is_paper: bool = True):
        self.appkey     = appkey
        self.appsecret  = appsecret
        self.account_no = account_no
        self.account_cd = account_cd
        self.is_paper       = is_paper
        self.base           = self.PAPER_BASE if is_paper else self.REAL_BASE
        self._token         = ""
        self._token_exp     = datetime.min
        self._token_fail_at = datetime.min   # 마지막 토큰 실패 시각
        self._lock          = threading.Lock()

    # ── 인증 ─────────────────────────────────────────────────────
    def _ensure_token(self):
        with self._lock:
            if datetime.now() < self._token_exp:
                return
            # 실패 후 2분간 재시도 방지 — 매 종목 호출마다 403 폭발 방지
            if (datetime.now() - self._token_fail_at).total_seconds() < 120:
                raise RuntimeError("🔑 API 토큰 발급 실패 상태 (2분 후 재시도)")
            try:
                r = requests.post(
                    f"{self.base}/oauth2/tokenP",
                    json={
                        "grant_type": "client_credentials",
                        "appkey"    : self.appkey,
                        "appsecret" : self.appsecret,
                    },
                    timeout=10,
                )
                r.raise_for_status()
            except Exception as e:
                self._token_fail_at = datetime.now()
                mode = "모의투자" if self.is_paper else "실전투자"
                push_log(f"🔑 토큰 발급 실패 ({mode}): {e}", "ERR")
                push_log("⚠️ API 설정 탭에서 AppKey/AppSecret 및 투자 모드를 확인하세요", "ERR")
                raise
            d = r.json()
            self._token         = d["access_token"]
            self._token_fail_at = datetime.min   # 성공 시 초기화
            # 만료 1시간 전에 갱신
            self._token_exp = datetime.now() + timedelta(seconds=d.get("expires_in", 86400) - 3600)
            push_log("🔑 KIS 토큰 발급 완료", "INFO")
            # 토큰 복구 시 종목별 오류 카운트 초기화 신호 전달
            TRADE_STATE["_token_ok_ts"] = time.time()
            TRADE_STATE["token"]     = self._token[:20] + "..."
            TRADE_STATE["token_exp"] = self._token_exp.strftime("%H:%M")

    def _headers(self, tr_id: str, extra: dict | None = None) -> dict:
        self._ensure_token()
        h = {
            "Content-Type" : "application/json; charset=utf-8",
            "authorization": f"Bearer {self._token}",
            "appkey"       : self.appkey,
            "appsecret"    : self.appsecret,
            "tr_id"        : tr_id,
            "custtype"     : "P",
        }
        if extra:
            h.update(extra)
        return h

    def _get(self, path: str, tr_id: str, params: dict) -> dict:
        r = requests.get(
            f"{self.base}{path}", headers=self._headers(tr_id),
            params=params, timeout=10
        )
        r.raise_for_status()
        return r.json()

    def _post(self, path: str, tr_id: str, body: dict) -> dict:
        r = requests.post(
            f"{self.base}{path}", headers=self._headers(tr_id),
            json=body, timeout=10
        )
        r.raise_for_status()
        return r.json()

    # ── 잔고 조회 ─────────────────────────────────────────────────
    def get_balance_kr(self) -> float:
        """국내주식 예수금 조회"""
        tr = "VTTC8434R" if self.is_paper else "TTTC8434R"
        d = self._get(
            "/uapi/domestic-stock/v1/trading/inquire-balance", tr,
            {
                "CANO": self.account_no, "ACNT_PRDT_CD": self.account_cd,
                "AFHR_FLPR_YN": "N", "OFL_YN": "", "INQR_DVSN": "02",
                "UNPR_DVSN": "01", "FUND_STTL_ICLD_YN": "N",
                "FNCG_AMT_AUTO_RDPT_YN": "N", "PRCS_DVSN": "00",
                "CTX_AREA_FK100": "", "CTX_AREA_NK100": "",
            }
        )
        return float(d.get("output2", [{}])[0].get("dnca_tot_amt", 0))

    def get_balance_us(self) -> float:
        """해외주식 달러 예수금 조회"""
        tr = "VTTS3012R" if self.is_paper else "TTTS3012R"
        d = self._get(
            "/uapi/overseas-stock/v1/trading/inquire-balance", tr,
            {
                "CANO": self.account_no, "ACNT_PRDT_CD": self.account_cd,
                "OVRS_EXCG_CD": "NAS", "TR_CRCY_CD": "USD",
                "CTX_AREA_FK200": "", "CTX_AREA_NK200": "",
            }
        )
        return float(d.get("output2", {}).get("tot_evlu_pfls_amt", 0) or 0)

    # ── 국내주식 현재가 ───────────────────────────────────────────
    def get_price_kr(self, code: str) -> dict:
        d = self._get(
            "/uapi/domestic-stock/v1/quotations/inquire-price",
            "FHKST01010100",
            {"fid_cond_mrkt_div_code": "J", "fid_input_iscd": code}
        )
        o = d.get("output", {})
        return {
            "code"      : code,
            "price"     : abs(int(o.get("stck_prpr", 0))),
            "open"      : abs(int(o.get("stck_oprc", 0))),
            "volume"    : abs(int(o.get("acml_vol", 0))),
            "change_pct": float(o.get("prdy_ctrt", 0)),
        }

    # ── 해외주식 현재가 ───────────────────────────────────────────
    EXCD_MAP = {  # 종목코드 앞글자로 거래소 추정
        "default": "NAS",  # 나스닥
    }

    # 거래소 맵 — US_POOL 및 주요 NYSE 종목 포함
    _NYSE_CODES = {
        "PLTR","CRM","ORCL","SHOP","SQ","UBER","SNAP","RBLX","U",
        "BRK","JPM","BAC","WMT","XOM","CVX","JNJ","PG","MA","V",
        "KO","DIS","GS","MS","C","T","VZ","IBM","GE","F","GM",
        "BA","CAT","MMM","HD","MCD","NKE","PFE","MRK","ABT","UNH",
    }

    def _excd(self, code: str) -> str:
        """종목코드로 거래소 코드 반환 (NAS / NYS)"""
        return "NYS" if code.upper() in self._NYSE_CODES else "NAS"

    def get_price_us(self, code: str) -> dict:
        d = self._get(
            "/uapi/overseas-price/v1/quotations/price",
            "HHDFS00000300",
            {"AUTH": "", "EXCD": self._excd(code), "SYMB": code}
        )
        o = d.get("output", {})
        return {
            "code"      : code,
            "price"     : float(o.get("last", 0)),
            "open"      : float(o.get("open", 0)),
            "volume"    : int(o.get("tvol", 0)),
            "change_pct": float(o.get("rate", 0)),
        }

    # ── 국내주식 주문 ─────────────────────────────────────────────
    def order_kr(self, code: str, qty: int, price: int, side: str) -> dict:
        """side: 'buy' | 'sell'"""
        tr_map = {
            ("buy",  True ): "VTTC0802U",
            ("sell", True ): "VTTC0801U",
            ("buy",  False): "TTTC0802U",
            ("sell", False): "TTTC0801U",
        }
        tr = tr_map[(side, self.is_paper)]
        return self._post(
            "/uapi/domestic-stock/v1/trading/order-cash", tr,
            {
                "CANO"        : self.account_no,
                "ACNT_PRDT_CD": self.account_cd,
                "PDNO"        : code,
                "ORD_DVSN"   : "01",           # 시장가
                "ORD_QTY"    : str(qty),
                "ORD_UNPR"   : "0",            # 시장가 → 0
            }
        )

    # ── 해외주식 주문 ─────────────────────────────────────────────
    def order_us(self, code: str, qty: int, price: float, side: str) -> dict:
        tr_map = {
            ("buy",  True ): "VTTT1002U",
            ("sell", True ): "VTTT1001U",
            ("buy",  False): "JTTT1002U",
            ("sell", False): "JTTT1006U",
        }
        tr = tr_map[(side, self.is_paper)]
        return self._post(
            "/uapi/overseas-stock/v1/trading/order", tr,
            {
                "CANO"         : self.account_no,
                "ACNT_PRDT_CD" : self.account_cd,
                "OVRS_EXCG_CD" : self._excd(code),
                "PDNO"         : code,
                "ORD_DVSN"    : "00",          # 지정가 (미국 시장가 지원 제한)
                "ORD_QTY"     : str(qty),
                "OVRS_ORD_UNPR": f"{price:.2f}",
            }
        )

    # ── 등락률 상위 종목 조회 (모의투자 포함 지원) ─────────────────
    def get_fluctuation_ranking(self, top_n: int = 30) -> list:
        """당일 등락률 상위 종목 조회 (FHPST01700000) — 모의/실전 공통"""
        try:
            d = self._get(
                "/uapi/domestic-stock/v1/ranking/fluctuation",
                "FHPST01700000",
                {
                    "fid_cond_mrkt_div_code" : "J",
                    "fid_cond_scr_div_code"  : "20170",
                    "fid_input_iscd"         : "0001",
                    "fid_rank_sort_cls_code" : "0",   # 0=상승률순
                    "fid_input_cnt_1"        : "0",
                    "fid_prc_cls_code"       : "1",
                    "fid_input_price_1"      : "1000",
                    "fid_input_price_2"      : "",
                    "fid_vol_cnt"            : "10000",
                    "fid_trgt_cls_code"      : "0",
                    "fid_trgt_exls_cls_code" : "0",
                    "fid_div_cls_code"       : "0",
                    "fid_rsfl_rate1"         : "",
                    "fid_rsfl_rate2"         : "",
                }
            )
            result = []
            for row in d.get("output", [])[:top_n]:
                code = row.get("stck_shrn_iscd", "").strip()
                if not code:
                    continue
                try:
                    price      = abs(int(row.get("stck_prpr", 0)))
                    change_pct = float(row.get("prdy_ctrt", 0))
                    volume     = abs(int(row.get("acml_vol", 0)))
                    vol_ratio  = float(row.get("vol_inrt", 0))   # 거래량 증가율
                    if price < 500:
                        continue  # 초저가 제외
                    result.append({
                        "code"       : code,
                        "name"       : row.get("hts_kor_isnm", code).strip(),
                        "price"      : price,
                        "change_pct" : change_pct,
                        "volume"     : volume,
                        "vol_ratio"  : vol_ratio,
                        "reason"     : _score_reason(change_pct, volume, vol_ratio),
                        "score"      : _calc_score(change_pct, volume, vol_ratio),
                    })
                except Exception:
                    continue
            result.sort(key=lambda x: x["score"], reverse=True)
            return result
        except Exception as e:
            push_log(f"등락률 순위 조회 오류: {e}", "WARN")
            return []

    def screen_us_stocks(self, pool: list, top_n: int = 20) -> list:
        """미국 종목 풀에서 당일 변동률 기준 스크리닝"""
        result = []
        for code, name in pool:
            try:
                info = self.get_price_us(code)
                if info["price"] <= 0:
                    continue
                cp  = info["change_pct"]
                vol = info["volume"]
                result.append({
                    "code"       : code,
                    "name"       : name,
                    "price"      : info["price"],
                    "change_pct" : cp,
                    "volume"     : vol,
                    "vol_ratio"  : 0,
                    "reason"     : _score_reason(cp, vol, 0),
                    "score"      : _calc_score(cp, vol, 0),
                })
                time.sleep(0.15)  # API 호출 제한 방지
            except Exception:
                continue
        result.sort(key=lambda x: x["score"], reverse=True)
        return result[:top_n]

    # ── 거래량 급등 종목 (국내 – 순위조회) ──────────────────────────
    def get_vol_surge_kr(self) -> list[dict]:
        """거래량 상위 종목 조회 (FHPST01710000)"""
        try:
            d = self._get(
                "/uapi/domestic-stock/v1/ranking/volume",
                "FHPST01710000",
                {
                    "fid_cond_mrkt_div_code": "J",
                    "fid_cond_scr_div_code" : "20171",
                    "fid_input_iscd"        : "0001",
                    "fid_div_cls_code"      : "0",
                    "fid_blng_cls_code"     : "0",
                    "fid_trgt_cls_code"     : "111111111",
                    "fid_trgt_exls_cls_code": "000000",
                    "fid_input_price_1"     : "1000",
                    "fid_input_price_2"     : "",
                    "fid_vol_cnt"           : "100000",
                    "fid_input_date_1"      : "",
                }
            )
            return [
                {
                    "code"      : row.get("mksc_shrn_iscd",""),
                    "name"      : row.get("hts_kor_isnm",""),
                    "price"     : int(row.get("stck_prpr", 0)),
                    "change_pct": float(row.get("prdy_ctrt", 0)),
                    "volume"    : int(row.get("acml_vol", 0)),
                }
                for row in d.get("output", [])[:20]
                if row.get("mksc_shrn_iscd","")
            ]
        except Exception as e:
            push_log(f"거래량 조회 오류: {e}", "WARN")
            return []


# ══════════════════════════════════════════════════════════════════
# 종목 추천 점수/이유 헬퍼
# ══════════════════════════════════════════════════════════════════
def _calc_score(change_pct, volume, vol_ratio):
    s = change_pct * 2.0
    if volume  > 5_000_000: s += 2
    elif volume > 1_000_000: s += 1
    if vol_ratio > 500: s += 3
    elif vol_ratio > 200: s += 2
    elif vol_ratio > 100: s += 1
    return round(s, 2)

def _score_reason(change_pct, volume, vol_ratio):
    r = []
    if change_pct >= 5:    r.append("🔥 급등")
    elif change_pct >= 3:  r.append("📈 강세")
    elif change_pct >= 1:  r.append("↗ 상승")
    if vol_ratio >= 500:   r.append("💥 거래량 폭발")
    elif vol_ratio >= 200: r.append("📊 거래량 급증")
    elif vol_ratio >= 100: r.append("📊 거래량 증가")
    if volume >= 5_000_000: r.append("🏦 대량 거래")
    return "  ".join(r) if r else "보통"

_RECOMMEND_CACHE  = {"ts": 0, "data": [], "market": ""}
_RECOMMEND_STATE  = {"loading": False}   # 백그라운드 스캔 상태

def _run_recommend_bg(cfg: dict):
    """백그라운드 스레드에서 종목 추천 실행"""
    global _RECOMMEND_CACHE, _RECOMMEND_STATE
    _RECOMMEND_STATE["loading"] = True
    now = time.time()
    mkt = cfg.get("market","KR")
    try:
        api = KisAPI(cfg["appkey"], cfg["appsecret"],
                     cfg.get("account_no",""), cfg.get("account_cd","01"),
                     cfg.get("is_paper", True))
        if mkt == "KR":
            result = api.get_fluctuation_ranking(30)
            if not result:
                push_log("등락률 API 미지원 → 직접 스캔","WARN")
                result = []
                for c2, name in KR_POOL:
                    try:
                        info = api.get_price_kr(c2)
                        if info["price"] > 0:
                            cp, vol = info["change_pct"], info["volume"]
                            result.append({"code":c2,"name":name,"price":info["price"],
                                "change_pct":cp,"volume":vol,"vol_ratio":0,
                                "reason":_score_reason(cp,vol,0),"score":_calc_score(cp,vol,0)})
                        time.sleep(0.08)
                    except Exception:
                        continue
                result.sort(key=lambda x: x["score"], reverse=True)
        else:
            result = api.screen_us_stocks(US_POOL, 20)
        _RECOMMEND_CACHE = {"ts": now, "data": result, "market": mkt}
        push_log(f"📋 종목 추천 완료: {len(result)}개", "INFO")
    except Exception as e:
        push_log(f"추천 조회 오류: {e}", "WARN")
    finally:
        _RECOMMEND_STATE["loading"] = False

def run_recommend(cfg: dict):
    """캐시 확인 후 필요시 백그라운드 스캔 시작, 현재 캐시 즉시 반환"""
    global _RECOMMEND_CACHE
    mkt  = cfg.get("market","KR")
    now  = time.time()
    # 유효 캐시 있으면 바로 반환
    if (now - _RECOMMEND_CACHE["ts"] < 300
            and _RECOMMEND_CACHE["market"] == mkt
            and not _RECOMMEND_STATE["loading"]):
        return _RECOMMEND_CACHE["data"]
    # 이미 로딩 중이면 현재 캐시 반환
    if _RECOMMEND_STATE["loading"]:
        return _RECOMMEND_CACHE["data"]
    # API KEY 없으면 빈 반환
    if not cfg.get("appkey"):
        return []
    # 백그라운드 스레드로 스캔 시작
    t = threading.Thread(target=_run_recommend_bg, args=(cfg,), daemon=True)
    t.start()
    return _RECOMMEND_CACHE["data"]  # 지금은 이전 결과(또는 빈 목록) 즉시 반환

def push_log(msg: str, lv: str = "INFO"):
    ts    = datetime.now().strftime("%H:%M:%S")
    entry = {"ts": ts, "lv": lv, "msg": msg}
    TRADE_STATE["log"].insert(0, entry)
    TRADE_STATE["log"] = TRADE_STATE["log"][:300]
    try:
        LOG_Q.put_nowait(entry)
    except queue.Full:
        pass


# ══════════════════════════════════════════════════════════════════
# 장 운영 시간 체크
# ══════════════════════════════════════════════════════════════════
def _us_dst(date: datetime) -> bool:
    """미국 DST(EDT) 적용 여부 — 3월 둘째 일요일 ~ 11월 첫째 일요일"""
    yr = date.year
    mar8  = datetime(yr, 3, 8)
    dst_s = mar8  + timedelta(days=(6 - mar8.weekday())  % 7)
    nov1  = datetime(yr, 11, 1)
    dst_e = nov1  + timedelta(days=(6 - nov1.weekday())  % 7)
    return dst_s.date() <= date.date() < dst_e.date()


def is_market_open(market: str) -> tuple[bool, str]:
    """(운영중 여부, 안내 메시지) 반환. 로컬 시스템 시각 기준(KST 가정)."""
    now     = datetime.now()
    weekday = now.weekday()   # 0=월, 5=토, 6=일
    t       = now.hour * 100 + now.minute   # 예: 09:05 → 905

    if weekday >= 5:
        return False, "주말 — 장 마감"

    if market == "KR":
        # 정규장 09:00 ~ 15:30
        if 900 <= t <= 1530:
            return True, ""
        if t < 900:
            return False, f"장 시작 전 (09:00 개장) — {9*60 - (now.hour*60+now.minute)}분 후"
        return False, f"장 마감 (15:30 종료, 내일 09:00 개장)"
    else:
        # 뉴욕 09:30 개장 = KST 22:30 (EDT·하절기) / 23:30 (EST·동절기)
        is_edt   = _us_dst(now)
        open_t   = 2230 if is_edt else 2330
        open_str = "22:30" if is_edt else "23:30"
        if t >= open_t or t <= 600:
            return True, ""
        return False, f"미국 장 시작 전 ({open_str} 개장 KST, {'EDT' if is_edt else 'EST'})"


# ══════════════════════════════════════════════════════════════════
# 텔레그램 알림
# ══════════════════════════════════════════════════════════════════
def tg_send(msg: str, cfg: dict):
    token = cfg.get("tg_token","")
    chat  = cfg.get("tg_chat","")
    if not token or not chat:
        return
    try:
        requests.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={"chat_id": chat, "text": msg, "parse_mode": "HTML"},
            timeout=5,
        )
    except Exception:
        pass


# ══════════════════════════════════════════════════════════════════
# 매매 전략 엔진
# ══════════════════════════════════════════════════════════════════
# ── 종목 풀 (추천 스크리닝 대상) ────────────────────────────────
KR_POOL = [
    # 금융
    ("055550","신한지주"),("105560","KB금융"),("086790","하나금융지주"),
    ("316140","우리금융지주"),("032830","삼성생명"),("000810","삼성화재"),
    # IT/플랫폼
    ("035720","카카오"),("035420","NAVER"),("017670","SK텔레콤"),
    ("030200","KT"),("036570","엔씨소프트"),("251270","넷마블"),
    # 전자/반도체
    ("005930","삼성전자"),("000660","SK하이닉스"),("066570","LG전자"),
    ("009150","삼성전기"),("028260","삼성물산"),("012330","현대모비스"),
    # 자동차/에너지
    ("005380","현대차"),("000270","기아"),("096770","SK이노베이션"),
    ("010950","S-Oil"),("003670","포스코퓨처엠"),("051910","LG화학"),
    # 바이오/헬스
    ("068270","셀트리온"),("207940","삼성바이오로직스"),("006400","삼성SDI"),
    # 기타 대형주
    ("003550","LG"),("015760","한국전력"),("000720","현대건설"),
    ("011170","롯데케미칼"),("010130","고려아연"),("047050","포스코인터내셔널"),
]
US_POOL = [
    ("AAPL","Apple"),("NVDA","NVIDIA"),("MSFT","Microsoft"),
    ("TSLA","Tesla"),("AMZN","Amazon"),("META","Meta"),
    ("GOOGL","Alphabet"),("AMD","AMD"),("PLTR","Palantir"),
    ("NFLX","Netflix"),("CRM","Salesforce"),("ORCL","Oracle"),
    ("SHOP","Shopify"),("COIN","Coinbase"),("SQ","Block"),
    ("UBER","Uber"),("LYFT","Lyft"),("SNAP","Snap"),
    ("RBLX","Roblox"),("U","Unity"),
]

def get_active_stocks(cfg: dict, market: str) -> list:
    """선택된 종목이 있으면 그것을, 없으면 풀 전체를 반환"""
    key = "selected_stocks_kr" if market == "KR" else "selected_stocks_us"
    sel = cfg.get(key, [])
    if sel:
        return [(s["code"], s["name"]) for s in sel]
    return KR_POOL if market == "KR" else US_POOL

# 하위 호환용 별칭
KR_STOCKS = KR_POOL
US_STOCKS = US_POOL


def trader_loop(cfg: dict):
    """실제 KIS API 연동 매매 루프"""
    market  = cfg["market"]
    is_kr   = market == "KR"
    sym     = "🇰🇷" if is_kr else "🇺🇸"
    cur_sym = "₩" if is_kr else "$"

    TRADE_STATE["status_msg"] = "🔑 API 토큰 발급 중..."
    try:
        api = KisAPI(
            cfg["appkey"], cfg["appsecret"],
            cfg["account_no"], cfg["account_cd"],
            cfg["is_paper"],
        )
    except Exception as e:
        push_log(f"API 초기화 실패: {e}", "ERR")
        TRADE_STATE["running"] = False
        TRADE_STATE["status_msg"] = ""
        return

    push_log(f"✅ {sym} 자동매매 시작 ({'모의투자' if cfg['is_paper'] else '실전'})", "INFO")
    push_log(f"계좌: {cfg['account_no']} | 익절 +{cfg['tp_pct']}% / 손절 -{cfg['sl_pct']}%", "INFO")

    price_err_count: dict = {}   # code → 연속 시세 오류 횟수 (로그 스팸 방지)

    # 잔고 초기 조회
    TRADE_STATE["status_msg"] = "💰 잔고 조회 중..."
    try:
        bal = api.get_balance_kr() if is_kr else api.get_balance_us()
        TRADE_STATE["balance"] = bal
        push_log(f"잔고: {cur_sym}{bal:,.0f}" if is_kr else f"잔고: {cur_sym}{bal:,.2f}", "INFO")
    except Exception as e:
        # 토큰 오류는 _ensure_token에서 이미 ERR 로그를 남겼으므로 중복 출력 방지
        if "tokenP" not in str(e) and "토큰" not in str(e):
            push_log(f"잔고 조회 실패: {e}", "WARN")
        TRADE_STATE["balance"] = 1_000_000 if is_kr else 10_000
    TRADE_STATE["status_msg"] = ""

    scan_n          = 0
    last_balance    = time.time()
    last_token_ok   = TRADE_STATE.get("_token_ok_ts", 0)
    stocks          = KR_STOCKS if is_kr else US_STOCKS
    watchlist       = {}   # code → {name, start, low_price, end}
    fail_count      = {}   # code → 연속 오류 횟수 (3회 이상이면 당일 스킵)
    tp  = cfg["tp_pct"]
    sl  = cfg["sl_pct"]
    dloss = cfg["dloss_pct"]

    while TRADE_STATE["running"]:
        now = datetime.now()
        scan_n += 1

        # ── 토큰 복구 시 fail_count 초기화 ────────────────────────────
        cur_token_ok = TRADE_STATE.get("_token_ok_ts", 0)
        if cur_token_ok != last_token_ok:
            fail_count.clear()
            last_token_ok = cur_token_ok
            push_log("🔄 토큰 복구 — 종목 오류 카운트 초기화", "INFO")

        # ── 1분마다 잔고 갱신 ──────────────────────────────────────
        if time.time() - last_balance > 60:
            try:
                TRADE_STATE["balance"] = api.get_balance_kr() if is_kr else api.get_balance_us()
                last_balance = time.time()
            except Exception:
                pass

        # ── 종목 스캔 (40초마다) ────────────────────────────────────
        if scan_n % 20 == 1:
            open_flag, closed_msg = is_market_open(market)
            if not open_flag:
                # 장 마감 시간: 1회만 알리고 대기
                if scan_n == 1 or scan_n % 300 == 1:   # 최초 or 10분마다
                    push_log(f"⏸ {sym} 장 외 시간 — {closed_msg}", "INFO")
                TRADE_STATE["status_msg"] = f"⏸ {closed_msg}"
            else:
                round_n = scan_n // 20 + 1
                push_log(f"📡 {sym} 종목 스캔 중... ({round_n}회차)", "SCAN")
                TRADE_STATE["status_msg"] = f"📡 종목 스캔 중... ({round_n}회차)"
                try:
                    # 국내 실전: 거래량 급등 순위 API 사용
                    # 국내 모의 / 미국: 설정 종목 리스트를 현재가 조회로 직접 스캔
                    if is_kr and not cfg.get("is_paper", True):
                        cands = api.get_vol_surge_kr()
                    else:
                        # 모의투자 or 미국: 최신 선택 종목 반영을 위해 설정 재로드
                        raw = get_active_stocks(load_cfg(), market)
                        cands = []
                        for code, name in raw:
                            if code in TRADE_STATE["positions"] or code in watchlist:
                                continue
                            if fail_count.get(code, 0) >= 3:
                                continue
                            try:
                                info = api.get_price_kr(code) if is_kr else api.get_price_us(code)
                                fail_count[code] = 0
                                cands.append({
                                    "code"      : code,
                                    "name"      : name,
                                    "price"     : info["price"],
                                    "change_pct": info["change_pct"],
                                    "volume"    : info["volume"],
                                })
                            except Exception as e:
                                if "tokenP" not in str(e) and "토큰" not in str(e):
                                    fail_count[code] = fail_count.get(code, 0) + 1
                                    if fail_count[code] == 3:
                                        push_log(f"⏭ [{name}] 서버 오류 반복 → 당일 스킵", "WARN")
                                continue

                    # ── 스캔 결과 요약 로그 ──────────────────────────────
                    matched = [s for s in cands if s.get("change_pct", 0) >= cfg["price_pct"]]
                    if cands:
                        top = sorted(cands, key=lambda x: x.get("change_pct", 0), reverse=True)[:3]
                        top_str = "  ".join(f"[{s['name']} {s['change_pct']:+.1f}%]" for s in top)
                        push_log(
                            f"📊 스캔 {len(cands)}개 조회 / {len(matched)}개 조건 충족 "
                            f"(변동 ≥{cfg['price_pct']}%)  {top_str}",
                            "SCAN"
                        )
                    else:
                        push_log(f"📊 스캔 결과: 조회된 종목 없음 (오류 또는 전종목 스킵)", "WARN")

                    for s in cands:
                        code = s["code"]
                        if code in TRADE_STATE["positions"] or code in watchlist:
                            continue
                        if len(TRADE_STATE["positions"]) >= cfg["max_pos"]:
                            break
                        if s.get("change_pct", 0) >= cfg["price_pct"] and s.get("price", 0) > 0:
                            watchlist[code] = {
                                "name"      : s["name"],
                                "start"     : time.time(),
                                "low_price" : s["price"],
                                "end"       : time.time() + 30 * 60,
                            }
                            pr = f"{cur_sym}{s['price']:,}" if is_kr else f"{cur_sym}{s['price']:.2f}"
                            push_log(f"👀 감시 시작 [{s['name']}] {pr} (변동 {s['change_pct']:+.2f}%)", "INFO")
                except Exception as e:
                    push_log(f"스캔 오류: {e}", "WARN")
                finally:
                    TRADE_STATE["status_msg"] = ""

        # ── 감시 리스트 → 매수 실행 ────────────────────────────────
        for code in list(watchlist.keys()):
            if not TRADE_STATE["running"]:
                break
            w = watchlist[code]
            try:
                info  = api.get_price_kr(code) if is_kr else api.get_price_us(code)
                price = info["price"]
                if price < w["low_price"]:
                    w["low_price"] = price

                if time.time() >= w["end"]:
                    # 30분 최저가로 매수
                    buy_price = w["low_price"]
                    if buy_price <= 0:
                        del watchlist[code]; continue

                    bal    = TRADE_STATE["balance"]
                    budget = bal * cfg["budget_pct"] / 100
                    qty    = max(1, int(budget / buy_price))

                    bp_str = f"{cur_sym}{int(buy_price):,}" if is_kr else f"{cur_sym}{float(buy_price):.2f}"
                    push_log(f"🛒 매수 시도 [{w['name']}] {bp_str} × {qty}", "BUY")
                    try:
                        if is_kr:
                            api.order_kr(code, int(qty), int(buy_price), "buy")
                        else:
                            api.order_us(code, qty, round(float(buy_price), 2), "buy")

                        TRADE_STATE["positions"][code] = {
                            "name"      : w["name"],
                            "qty"       : qty,
                            "buy_price" : buy_price,
                            "pnl_pct"   : 0.0,
                            "high_pct"  : 0.0,
                            "currency"  : cur_sym,
                        }
                        TRADE_STATE["trade_count"] += 1
                        push_log(f"✅ 매수 완료 [{w['name']}] {bp_str} × {qty}", "BUY")
                        tg_send(f"✅ <b>매수</b> [{w['name']}] {bp_str} × {qty}", cfg)
                    except Exception as e:
                        push_log(f"매수 주문 실패 [{code}]: {e}", "ERR")

                    del watchlist[code]
            except Exception as e:
                if "tokenP" not in str(e) and "토큰" not in str(e):
                    fail_count[code] = fail_count.get(code, 0) + 1
                    if fail_count.get(code, 0) >= 5:
                        push_log(f"⏭ [{w['name']}] 반복 오류 → 감시 해제", "WARN")
                        watchlist.pop(code, None)

        # ── 포지션 모니터링 → 익절/손절 ───────────────────────────
        for code in list(TRADE_STATE["positions"].keys()):
            if not TRADE_STATE["running"]:
                break
            pos = TRADE_STATE["positions"][code]
            try:
                info  = api.get_price_kr(code) if is_kr else api.get_price_us(code)
                price = info["price"]
                if price <= 0:
                    continue

                pnl_pct = (price - pos["buy_price"]) / pos["buy_price"] * 100
                pos["pnl_pct"] = round(pnl_pct, 2)
                if pnl_pct > pos["high_pct"]:
                    pos["high_pct"] = pnl_pct

                # 트레일링 스탑 or 고정 손절
                sl_trigger = (
                    pnl_pct <= -(pos["high_pct"] - cfg["trail_gap"]) and pos["high_pct"] > 0
                ) if cfg.get("trail") else pnl_pct <= -sl

                reason = None
                if pnl_pct >= tp:
                    reason = "take_profit"
                elif sl_trigger:
                    reason = "stop_loss"

                if reason:
                    try:
                        if is_kr:
                            api.order_kr(code, int(pos["qty"]), int(price), "sell")
                        else:
                            api.order_us(code, int(pos["qty"]), price, "sell")

                        pnl_amt = pos["buy_price"] * pos["qty"] * pnl_pct / 100
                        TRADE_STATE["daily_pnl"] += pnl_amt
                        TRADE_STATE["trade_count"] += 1

                        emoji = "🎯" if reason == "take_profit" else "🛑"
                        label = "익절" if reason == "take_profit" else "손절"
                        amt_s = f"{cur_sym}{abs(pnl_amt):,.0f}" if is_kr else f"{cur_sym}{abs(pnl_amt):.2f}"
                        push_log(
                            f"{emoji} {label} [{pos['name']}] {pnl_pct:+.2f}% ({'+' if pnl_amt>=0 else ''}{amt_s})",
                            "WIN" if reason == "take_profit" else "LOSS",
                        )
                        tg_send(
                            f"{emoji} <b>{label}</b> [{pos['name']}] {pnl_pct:+.2f}%\n"
                            f"손익: {'+' if pnl_amt>=0 else ''}{amt_s}", cfg
                        )
                        del TRADE_STATE["positions"][code]
                    except Exception as e:
                        push_log(f"매도 주문 실패 [{code}]: {e}", "ERR")

            except Exception as e:
                cnt = price_err_count.get(code, 0) + 1
                price_err_count[code] = cnt
                # 첫 번째와 10회마다만 출력 (2초 간격이면 20초에 1회)
                if cnt == 1 or cnt % 10 == 0:
                    push_log(f"시세 조회 오류 [{code}] ({cnt}회 연속): {e}", "WARN")
            else:
                price_err_count.pop(code, None)  # 성공 시 카운터 초기화

        # ── 일일 손실 한도 ─────────────────────────────────────────
        bal = TRADE_STATE["balance"]
        if bal > 0 and TRADE_STATE["daily_pnl"] / bal * 100 <= -dloss:
            push_log(f"🚨 일일 손실 한도 -{dloss}% 초과 → 자동 중단", "ERR")
            tg_send(f"🚨 <b>일일 손실 한도 초과</b> → 자동 중단", cfg)
            break

        time.sleep(2)

    TRADE_STATE["running"] = False
    TRADE_STATE["status_msg"] = ""
    push_log("⏹ 자동매매 종료", "INFO")


# ══════════════════════════════════════════════════════════════════
# 내장 HTML UI
# ══════════════════════════════════════════════════════════════════
HTML = r"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>KIS 자동매매</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
:root{
  --bg:#0d0f14;--bg2:#151820;--bg3:#1c2030;--bg4:#232840;
  --border:#252b3b;--border2:#323a52;
  --text:#e2e4ed;--muted:#6b7490;--hint:#3a4160;
  --blue:#4f8fff;--blue2:#2a5fd4;
  --green:#27ae60;--red:#c0392b;--red2:#e74c3c;
  --amber:#f39c12;--radius:9px;
}
html,body{height:100%;background:var(--bg);color:var(--text);
  font-family:'Noto Sans KR',system-ui,sans-serif;font-size:14px;overflow:hidden}
.shell{display:flex;flex-direction:column;height:100vh}

header{background:var(--bg2);border-bottom:1px solid var(--border);
  padding:0 20px;height:52px;display:flex;align-items:center;
  justify-content:space-between;flex-shrink:0;gap:12px}
.logo{display:flex;align-items:center;gap:9px;font-weight:700;font-size:15px}
.logo-dot{width:8px;height:8px;border-radius:50%;background:var(--blue)}
.header-center{flex:1;display:flex;justify-content:center}
.mkt-sw{display:flex;background:var(--bg3);border:1px solid var(--border2);
  border-radius:8px;padding:3px;gap:2px}
.mbt{padding:5px 16px;border-radius:5px;border:none;cursor:pointer;
  font-size:12px;font-weight:600;background:transparent;color:var(--muted);transition:all .2s}
.mbt.on{background:var(--bg2);color:var(--text);border:1px solid var(--border2)}
.pill{display:flex;align-items:center;gap:6px;padding:5px 12px;border-radius:20px;
  font-size:12px;font-weight:600;border:1px solid;transition:all .3s}
.pill.off{border-color:var(--border2);color:var(--muted)}
.pill.on{border-color:var(--green);color:var(--green)}
.pill .dot{width:6px;height:6px;border-radius:50%;background:currentColor}
.pill.on .dot{animation:blink 1.6s infinite}
@keyframes blink{0%,100%{opacity:1}50%{opacity:.2}}

nav{background:var(--bg2);border-bottom:1px solid var(--border);
  padding:0 20px;display:flex;flex-shrink:0}
.tab{padding:11px 15px;cursor:pointer;font-size:13px;color:var(--muted);
  border-bottom:2px solid transparent;transition:all .2s;user-select:none;white-space:nowrap}
.tab:hover{color:var(--text)}
.tab.on{color:var(--blue);border-bottom-color:var(--blue);font-weight:600}

.content{flex:1;overflow-y:auto;padding:18px 22px}
.page{display:none;max-width:1080px;margin:0 auto}
.page.on{display:block}

.card{background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);
  padding:18px 20px;margin-bottom:14px}
.card-title{font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;
  color:var(--muted);margin-bottom:14px}

.ctrl-bar{background:var(--bg3);border:1px solid var(--border2);border-radius:var(--radius);
  padding:12px 18px;margin-bottom:14px;display:flex;align-items:center;
  justify-content:space-between;gap:12px;flex-wrap:wrap}
.ctrl-info{font-size:12px;color:var(--muted);line-height:2}
.ctrl-info b{color:var(--text)}

.btn{padding:8px 16px;border-radius:6px;border:none;cursor:pointer;font-size:13px;
  font-weight:600;transition:all .15s;display:inline-flex;align-items:center;gap:5px}
.btn:disabled{opacity:.3;cursor:not-allowed}
.btn-blue{background:var(--blue);color:#fff}
.btn-blue:hover:not(:disabled){background:var(--blue2)}
.btn-red{background:var(--red);color:#fff}
.btn-red:hover:not(:disabled){background:var(--red2)}
.btn-ghost{background:transparent;border:1px solid var(--border2);color:var(--muted)}
.btn-ghost:hover{border-color:var(--blue);color:var(--blue)}

.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:11px;margin-bottom:14px}
.stat{background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);padding:14px 16px}
.stat-lbl{font-size:10px;color:var(--muted);margin-bottom:5px;font-weight:700;letter-spacing:.06em}
.stat-val{font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;transition:color .3s}
.cg{color:var(--green)}.cr{color:var(--red2)}.cb{color:var(--blue)}.ct{color:var(--text)}

.tbl{width:100%;border-collapse:collapse}
.tbl th{font-size:10px;color:var(--muted);font-weight:700;text-align:left;
  padding:7px 11px;border-bottom:1px solid var(--border)}
.tbl td{padding:9px 11px;border-bottom:1px solid var(--border);font-size:12px}
.tbl tr:last-child td{border:none}
.tbl tr:hover td{background:rgba(255,255,255,.015)}
.badge{display:inline-block;padding:2px 7px;border-radius:4px;font-size:11px;font-weight:700}
.b-pos{background:rgba(39,174,96,.18);color:var(--green)}
.b-neg{background:rgba(192,57,43,.18);color:var(--red2)}
.empty-msg{text-align:center;padding:28px;color:var(--hint);font-size:13px}

.log-box{background:var(--bg);border:1px solid var(--border);border-radius:6px;
  height:210px;overflow-y:auto;padding:9px 11px;font-family:monospace;font-size:11.5px}
.le{display:flex;gap:9px;padding:2.5px 0;border-bottom:1px solid rgba(255,255,255,.025)}
.le:last-child{border:none}
.l-ts{color:var(--hint);min-width:56px;flex-shrink:0}
.l-lv{min-width:38px;flex-shrink:0;font-weight:700}
.l-lv.INFO,.l-lv.SCAN{color:var(--hint)}
.l-lv.BUY{color:var(--blue)}.l-lv.WIN{color:var(--green)}
.l-lv.LOSS{color:var(--red2)}.l-lv.ERR{color:var(--red2)}.l-lv.WARN{color:var(--amber)}
.l-msg{flex:1;word-break:break-all;color:var(--muted)}
.l-msg.BUY{color:var(--blue)}.l-msg.WIN{color:var(--green)}
.l-msg.LOSS{color:var(--red2)}.l-msg.ERR{color:var(--red2)}

.form-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.fg{display:flex;flex-direction:column;gap:6px}
.fg.full{grid-column:1/-1}
.fg label{font-size:11px;color:var(--muted);font-weight:700;letter-spacing:.04em}
.fg input[type=text],.fg input[type=password]{
  background:var(--bg3);border:1px solid var(--border2);border-radius:6px;
  padding:9px 12px;color:var(--text);font-size:13px;width:100%;outline:none;transition:border-color .2s}
.fg input:focus{border-color:var(--blue)}
.fg input::placeholder{color:var(--hint)}
.tag{display:inline-block;padding:2px 7px;border-radius:4px;font-size:10px;font-weight:700;margin-left:4px}
.tag-red{background:rgba(192,57,43,.2);color:var(--red2)}
.tag-green{background:rgba(39,174,96,.15);color:var(--green)}
.tag-amber{background:rgba(243,156,18,.15);color:var(--amber)}

.rng-row{display:flex;align-items:center;gap:10px}
.rng-row input[type=range]{flex:1;accent-color:var(--blue);cursor:pointer}
.rng-val{min-width:52px;text-align:right;font-size:13px;font-weight:700}

.tg-wrap{position:relative;display:inline-block;width:38px;height:21px;cursor:pointer}
.tg-wrap input{opacity:0;width:0;height:0}
.tg-track{position:absolute;inset:0;background:var(--border2);border-radius:11px;transition:.25s}
.tg-track:before{position:absolute;content:"";height:15px;width:15px;
  left:3px;bottom:3px;background:#fff;border-radius:50%;transition:.25s}
.tg-wrap input:checked+.tg-track{background:var(--blue)}
.tg-wrap input:checked+.tg-track:before{transform:translateX(17px)}

.info-box{background:rgba(79,143,255,.07);border:1px solid rgba(79,143,255,.2);
  border-radius:6px;padding:11px 14px;font-size:12px;color:#7aa8f0;line-height:1.8;margin-top:10px}
.warn-box{background:rgba(192,57,43,.07);border:1px solid rgba(192,57,43,.2);
  border-radius:6px;padding:11px 14px;font-size:12px;color:#e88;line-height:1.8;margin-top:8px}

.strat-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.sc{background:var(--bg3);border:1.5px solid var(--border);border-radius:var(--radius);
  padding:14px;cursor:pointer;transition:all .2s;position:relative;user-select:none}
.sc.active{border-color:var(--blue);background:rgba(79,143,255,.06)}
.sc-head{display:flex;align-items:flex-start;gap:10px;margin-bottom:8px}
.sc-icon{width:32px;height:32px;border-radius:7px;background:var(--bg4);
  display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0}
.sc.active .sc-icon{background:rgba(79,143,255,.2)}
.sc-title{font-size:13px;font-weight:700;margin-bottom:2px}
.sc-sub{font-size:11px;color:var(--muted)}
.sc-toggle{position:absolute;top:12px;right:12px}
.sc-desc{font-size:11px;color:var(--muted);line-height:1.6;
  border-top:1px solid var(--border);padding-top:8px;margin-top:4px}

.step-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:14px}
.rec-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.rec-card{background:var(--bg3);border:1.5px solid var(--border);border-radius:var(--radius);
  padding:14px;cursor:pointer;transition:all .15s;position:relative}
.rec-card:hover{border-color:var(--border2)}
.rec-card.sel{border-color:var(--green);background:rgba(39,174,96,.06)}
.rec-rank{position:absolute;top:10px;left:12px;font-size:10px;font-weight:700;
  color:var(--hint);letter-spacing:.05em}
.rec-cb{position:absolute;top:10px;right:12px;width:18px;height:18px;border-radius:50%;
  border:2px solid var(--border2);display:flex;align-items:center;justify-content:center;
  font-size:10px;transition:all .2s}
.rec-card.sel .rec-cb{background:var(--green);border-color:var(--green);color:#fff}
.rec-name{font-size:14px;font-weight:700;margin:18px 0 4px}
.rec-code{font-size:10px;color:var(--hint);margin-bottom:8px}
.rec-price{font-size:13px;font-weight:600;margin-bottom:4px}
.rec-change{font-size:20px;font-weight:700;margin-bottom:6px}
.rec-reason{font-size:11px;color:var(--muted);line-height:1.5;min-height:28px}
.rec-bar{height:3px;border-radius:2px;margin-top:10px;background:var(--border)}
.rec-bar-fill{height:100%;border-radius:2px;background:var(--green);transition:width .4s}
.sel-summary{display:flex;align-items:center;justify-content:space-between;
  background:var(--bg3);border:1px solid var(--border2);border-radius:var(--radius);
  padding:12px 18px;margin-bottom:14px;flex-wrap:wrap;gap:10px}
.sel-names{font-size:12px;color:var(--muted);flex:1}
.sel-names b{color:var(--text)}

.sort-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:12px}
.sort-bar span{font-size:11px;color:var(--muted);font-weight:700;letter-spacing:.04em;margin-right:2px}
.sort-btn{padding:4px 11px;border-radius:5px;border:1px solid var(--border2);
  background:transparent;color:var(--muted);font-size:11px;font-weight:600;cursor:pointer;transition:all .15s}
.sort-btn:hover{border-color:var(--blue);color:var(--blue)}
.sort-btn.on{background:var(--blue);border-color:var(--blue);color:#fff}
.sort-btn.dir{min-width:68px;text-align:center}
.spin{display:inline-block;animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.step{background:var(--bg3);border:1px solid var(--border);border-radius:var(--radius);padding:14px}
.step-num{font-size:10px;font-weight:700;color:var(--blue);margin-bottom:6px}
.step-title{font-size:12px;font-weight:700;margin-bottom:4px}
.step-desc{font-size:11px;color:var(--muted);line-height:1.6}

#toast{position:fixed;bottom:20px;right:20px;background:var(--bg3);
  border:1px solid var(--border2);border-radius:8px;padding:11px 18px;font-size:13px;
  opacity:0;transform:translateY(10px);transition:all .25s;pointer-events:none;z-index:999}
#toast.show{opacity:1;transform:translateY(0)}
#toast.ok{border-left:3px solid var(--green)}
#toast.err{border-left:3px solid var(--red2);color:var(--red2)}

#init-overlay{position:fixed;inset:0;background:var(--bg);display:flex;flex-direction:column;
  align-items:center;justify-content:center;z-index:9998;gap:16px;
  transition:opacity .5s ease}
#init-overlay.done{opacity:0;pointer-events:none}
.init-spinner{width:38px;height:38px;border:3px solid var(--border2);
  border-top-color:var(--blue);border-radius:50%;animation:spin .8s linear infinite}
.init-txt{color:var(--muted);font-size:13px;letter-spacing:.02em}

.scan-badge{display:inline-flex;align-items:center;gap:5px;
  background:rgba(79,143,255,.12);border:1px solid rgba(79,143,255,.25);
  border-radius:20px;padding:3px 10px;font-size:11px;color:var(--blue)}

@media(max-width:720px){
  .stats,.step-grid{grid-template-columns:1fr 1fr}
  .form-grid,.strat-grid{grid-template-columns:1fr}
  .fg.full{grid-column:1}
}
</style>
</head>
<body>
<div id="init-overlay">
  <div class="init-spinner"></div>
  <div class="init-txt" id="init-msg">서버에 연결 중...</div>
</div>
<div class="shell">

<header>
  <div class="logo"><div class="logo-dot"></div>KIS 자동매매</div>
  <div class="header-center">
    <div class="mkt-sw">
      <button class="mbt on" id="mbt-kr" onclick="setMkt('KR')">🇰🇷 한국</button>
      <button class="mbt"    id="mbt-us" onclick="setMkt('US')">🇺🇸 미국</button>
    </div>
  </div>
  <div class="pill off" id="pill"><div class="dot"></div><span id="pill-txt">대기 중</span></div>
</header>

<nav>
  <div class="tab on" onclick="goTab('dash')">📊 대시보드</div>
  <div class="tab"    onclick="goTab('pick')">🔍 종목 추천</div>
  <div class="tab"    onclick="goTab('strat')">🧠 전략</div>
  <div class="tab"    onclick="goTab('risk')">⚖️ 익절/손절</div>
  <div class="tab"    onclick="goTab('api')">🔑 API 설정</div>
  <div class="tab"    onclick="goTab('guide')">📖 가이드</div>
</nav>

<div class="content">

<!-- ══ 대시보드 ══════════════════════════════════════════════════ -->
<div class="page on" id="pg-dash">
  <div class="ctrl-bar">
    <div class="ctrl-info">
      시장: <b id="d-mkt">-</b> &nbsp;|&nbsp;
      계좌: <b id="d-acc">-</b> &nbsp;|&nbsp;
      모드: <b id="d-mode">-</b> &nbsp;|&nbsp;
      익절 <b id="d-tp" style="color:var(--green)">-</b> / 손절 <b id="d-sl" style="color:var(--red2)">-</b>
    </div>
    <div style="display:flex;align-items:center;gap:8px">
      <span id="status-badge" class="scan-badge" style="display:none">
        <span class="spin">⟳</span><span id="status-txt"></span>
      </span>
      <button class="btn btn-blue" id="btn-start" onclick="startBot()">▶ 시작</button>
      <button class="btn btn-red"  id="btn-stop"  onclick="stopBot()" disabled>⏹ 중단</button>
    </div>
  </div>
  <div class="stats">
    <div class="stat"><div class="stat-lbl">일일 손익</div><div class="stat-val ct" id="d-pnl">-</div></div>
    <div class="stat"><div class="stat-lbl">보유 종목</div><div class="stat-val cb" id="d-pos">0</div></div>
    <div class="stat"><div class="stat-lbl">총 거래</div><div class="stat-val ct" id="d-trades">0</div></div>
    <div class="stat"><div class="stat-lbl">잔고</div><div class="stat-val ct" id="d-bal">-</div></div>
  </div>
  <div class="card">
    <div class="card-title">보유 포지션</div>
    <div id="pos-wrap"><div class="empty-msg">포지션 없음</div></div>
  </div>
  <div class="card">
    <div class="card-title">실시간 로그</div>
    <div class="log-box" id="log-box"></div>
  </div>
</div>

<!-- ══ 종목 추천 ══════════════════════════════════════════════════ -->
<div class="page" id="pg-pick">

  <div class="sel-summary">
    <div class="sel-names" id="sel-summary-txt">선택된 종목 없음 — 추천 목록에서 종목을 선택하면 해당 종목만 자동매매합니다</div>
    <div style="display:flex;gap:8px">
      <button class="btn btn-ghost btn-sm" onclick="clearStocks()" style="font-size:12px;padding:6px 12px">전체 해제</button>
      <button class="btn btn-blue btn-sm" onclick="saveStocks()" style="font-size:12px;padding:6px 14px">✓ 저장</button>
    </div>
  </div>

  <div class="card">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
      <div class="card-title" style="margin-bottom:0">오늘의 추천 종목 <span id="rec-mkt-lbl"></span></div>
      <button class="btn btn-ghost" id="btn-refresh" onclick="loadRecommend(true)" style="font-size:12px;padding:6px 14px">
        🔄 새로고침
      </button>
    </div>
    <div class="sort-bar">
      <span>정렬</span>
      <button class="sort-btn on" id="sb-score"     onclick="setSortBy('score')">추천점수</button>
      <button class="sort-btn"    id="sb-change_pct" onclick="setSortBy('change_pct')">등락률</button>
      <button class="sort-btn"    id="sb-volume"     onclick="setSortBy('volume')">거래량</button>
      <button class="sort-btn"    id="sb-price"      onclick="setSortBy('price')">주가</button>
      <button class="sort-btn dir" id="sb-dir"       onclick="toggleSortDir()">▼ 높은순</button>
    </div>
    <div id="rec-status" style="text-align:center;padding:20px;color:var(--muted);font-size:13px">
      로딩 중...
    </div>
    <div class="rec-grid" id="rec-grid"></div>
  </div>

  <div class="card" style="background:var(--bg3)">
    <div class="card-title">💡 종목 추천 기준</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;font-size:12px;color:var(--muted)">
      <div>📈 <b style="color:var(--text)">등락률</b><br>당일 시가 대비 얼마나 올랐는지 기준. 상승률이 높을수록 모멘텀이 강합니다.</div>
      <div>💥 <b style="color:var(--text)">거래량 변화</b><br>평소 대비 거래량이 얼마나 늘었는지. 폭발적 거래량은 강한 매수 신호입니다.</div>
      <div>🏦 <b style="color:var(--text)">절대 거래량</b><br>당일 실제 거래 주수. 대량 거래는 기관·외국인 참여를 의미합니다.</div>
    </div>
  </div>
</div>

<!-- ══ 전략 ═════════════════════════════════════════════════════ -->
<div class="page" id="pg-strat">
  <div class="card">
    <div class="card-title">기본 스크리닝</div>
    <div class="form-grid">
      <div class="fg">
        <label>거래량 급등 배율</label>
        <div class="rng-row">
          <input type="range" id="s-vol" min="1.5" max="10" step="0.5" value="3"
            oninput="document.getElementById('v-vol').textContent=this.value+'x'">
          <span class="rng-val cb" id="v-vol">3x</span>
        </div>
      </div>
      <div class="fg">
        <label>시가 대비 최소 상승률</label>
        <div class="rng-row">
          <input type="range" id="s-price" min="0.3" max="10" step="0.1" value="2"
            oninput="document.getElementById('v-price').textContent=this.value+'%'">
          <span class="rng-val cb" id="v-price">2%</span>
        </div>
      </div>
      <div class="fg">
        <label>1회 매수 금액 (잔고 대비)</label>
        <div class="rng-row">
          <input type="range" id="s-budget" min="5" max="50" step="5" value="10"
            oninput="document.getElementById('v-budget').textContent=this.value+'%'">
          <span class="rng-val cb" id="v-budget">10%</span>
        </div>
      </div>
      <div class="fg">
        <label>최대 동시 보유 종목</label>
        <div class="rng-row">
          <input type="range" id="s-maxpos" min="1" max="10" step="1" value="3"
            oninput="document.getElementById('v-maxpos').textContent=this.value+'종목'">
          <span class="rng-val cb" id="v-maxpos">3종목</span>
        </div>
      </div>
    </div>
  </div>
  <div class="card">
    <div class="card-title">전략 선택</div>
    <div class="strat-grid" id="strat-grid"></div>
    <div class="info-box">💡 활성 전략 조건이 AND로 적용됩니다. 처음엔 모멘텀 단독 권장.</div>
  </div>
  <div style="display:flex;gap:10px;margin-top:4px">
    <button class="btn btn-blue" onclick="saveAll()">💾 저장</button>
    <button class="btn btn-ghost" onclick="resetAll()">↺ 초기화</button>
  </div>
</div>

<!-- ══ 익절/손절 ════════════════════════════════════════════════ -->
<div class="page" id="pg-risk">
  <div class="card">
    <div class="card-title">익절 / 손절 설정</div>
    <div class="form-grid">
      <div class="fg">
        <label>익절 목표</label>
        <div class="rng-row">
          <input type="range" id="r-tp" min="0.3" max="10" step="0.1" value="1" oninput="updateRisk()">
          <span class="rng-val cg" id="v-tp">+1.0%</span>
        </div>
      </div>
      <div class="fg">
        <label>손절 기준</label>
        <div class="rng-row">
          <input type="range" id="r-sl" min="0.3" max="10" step="0.1" value="1" oninput="updateRisk()">
          <span class="rng-val cr" id="v-sl">-1.0%</span>
        </div>
      </div>
      <div class="fg">
        <label>트레일링 스탑 <span class="tag tag-amber">추천</span></label>
        <div style="display:flex;gap:8px;align-items:center;padding-top:4px">
          <label class="tg-wrap">
            <input type="checkbox" id="r-trail" onchange="updateTrailUI()">
            <div class="tg-track"></div>
          </label>
          <span style="font-size:12px;color:var(--muted)" id="trail-txt">OFF — 고정 손절</span>
        </div>
      </div>
      <div class="fg" id="trail-wrap" style="opacity:.35">
        <label>트레일링 간격 (고점 대비)</label>
        <div class="rng-row">
          <input type="range" id="r-trail-gap" min="0.5" max="5" step="0.1" value="1.5"
            oninput="document.getElementById('v-trail').textContent=this.value+'%'">
          <span class="rng-val" id="v-trail" style="color:var(--amber)">1.5%</span>
        </div>
      </div>
      <div class="fg full">
        <label>일일 손실 한도 (초과 시 자동 중단)</label>
        <div class="rng-row">
          <input type="range" id="r-dloss" min="1" max="10" step="0.5" value="3"
            oninput="document.getElementById('v-dloss').textContent='-'+this.value+'%'">
          <span class="rng-val cr" id="v-dloss">-3%</span>
        </div>
      </div>
    </div>
    <!-- 손익비 -->
    <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">
      <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px">
        <span style="color:var(--red2)" id="bar-sl-lbl">손절 -1.0%</span>
        <span style="color:var(--muted)">매수가 기준</span>
        <span style="color:var(--green)" id="bar-tp-lbl">익절 +1.0%</span>
      </div>
      <div style="position:relative;height:10px;background:var(--bg3);border-radius:5px;border:1px solid var(--border2)">
        <div id="bar-sl" style="position:absolute;top:0;bottom:0;left:0;background:rgba(192,57,43,.35);border-radius:5px 0 0 5px;width:30%"></div>
        <div style="position:absolute;top:-3px;bottom:-3px;left:50%;width:2px;background:var(--border2);transform:translateX(-50%)"></div>
        <div id="bar-tp" style="position:absolute;top:0;bottom:0;right:0;background:rgba(39,174,96,.35);border-radius:0 5px 5px 0;width:30%"></div>
      </div>
      <div style="display:flex;justify-content:space-between;margin-top:8px;font-size:12px">
        <span class="rng-val" id="rr-badge" style="font-size:12px;padding:3px 10px;border-radius:4px">1 : 1.0</span>
        <span style="color:var(--muted)">최대이익 <b id="rr-gain" style="color:var(--green)">-</b> / 손실 <b id="rr-loss" style="color:var(--red2)">-</b></span>
      </div>
    </div>
  </div>
  <div style="display:flex;gap:10px;margin-top:4px">
    <button class="btn btn-blue" onclick="saveAll()">💾 저장</button>
    <button class="btn btn-ghost" onclick="resetAll()">↺ 초기화</button>
  </div>
</div>

<!-- ══ API 설정 ═══════════════════════════════════════════════════ -->
<div class="page" id="pg-api">
  <div class="card">
    <div class="card-title">한국투자증권 KIS OpenAPI</div>
    <div class="form-grid">
      <div class="fg">
        <label>APP KEY (36자리)</label>
        <input type="password" id="a-key" placeholder="PSxxxxxxxxxxxxxxxxxx...">
      </div>
      <div class="fg">
        <label>APP SECRET (180자리)</label>
        <input type="password" id="a-secret" placeholder="xxxxxxxxxxxxxxxxxxxxxxxxx...">
      </div>
      <div class="fg">
        <label>계좌번호 앞 8자리</label>
        <input type="text" id="a-acc" placeholder="12345678" maxlength="8">
      </div>
      <div class="fg">
        <label>계좌상품코드 (보통 01)</label>
        <input type="text" id="a-cd" placeholder="01" maxlength="2" value="01">
      </div>
      <div class="fg full">
        <label>투자 모드</label>
        <div style="display:flex;gap:16px;padding-top:6px">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px">
            <input type="radio" name="mode" id="r-paper" value="paper" checked>
            <span>🟡 모의투자 (권장)</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px">
            <input type="radio" name="mode" id="r-real"  value="real">
            <span>🔴 실전투자 <span class="tag tag-red">주의</span></span>
          </label>
        </div>
      </div>
    </div>
    <div class="warn-box">
      ⚠️ APP KEY / SECRET은 KIS Developers 포털(apiportal.koreainvestment.com)에서 발급받으세요.<br>
      실전투자와 모의투자의 KEY는 별도로 발급됩니다. 반드시 일치하는 KEY를 사용하세요.
    </div>
  </div>
  <div class="card">
    <div class="card-title">텔레그램 알림 <span class="tag tag-amber">선택</span></div>
    <div class="form-grid">
      <div class="fg">
        <label>봇 토큰 (@BotFather)</label>
        <input type="password" id="a-tgtoken" placeholder="1234567890:AAAA...">
      </div>
      <div class="fg">
        <label>Chat ID (@userinfobot)</label>
        <input type="text" id="a-tgchat" placeholder="-100123456789">
      </div>
    </div>
  </div>
  <div style="display:flex;gap:10px;margin-top:4px">
    <button class="btn btn-blue" onclick="saveAll()">💾 저장</button>
    <button class="btn btn-ghost" onclick="resetAll()">↺ 초기화</button>
  </div>
</div>

<!-- ══ 가이드 ═════════════════════════════════════════════════════ -->
<div class="page" id="pg-guide">
  <div class="step-grid">
    <div class="step">
      <div class="step-num">STEP 01</div>
      <div class="step-title">KIS 계좌 & API 발급</div>
      <div class="step-desc">한국투자증권 계좌 개설 후 KIS Developers 포털에서 APP KEY / SECRET 발급. 모의투자와 실전투자 키는 별도.</div>
    </div>
    <div class="step">
      <div class="step-num">STEP 02</div>
      <div class="step-title">Python 환경 설치</div>
      <div class="step-desc"><code style="color:var(--blue)">pip install requests</code> 한 줄이면 됩니다. Python 3.8 이상 필요. Windows / Mac / Linux 모두 동작.</div>
    </div>
    <div class="step">
      <div class="step-num">STEP 03</div>
      <div class="step-title">API 키 & 전략 설정</div>
      <div class="step-desc">🔑 API 설정 탭에 KEY 입력, 🧠 전략 탭에서 전략 선택, ⚖️ 익절/손절 설정 후 저장.</div>
    </div>
    <div class="step">
      <div class="step-num">STEP 04</div>
      <div class="step-title">모의투자 → 실전 순서로</div>
      <div class="step-desc">2주 이상 모의투자로 검증 후 실전 전환. 실전은 소액(100~200만원)부터 시작 권장.</div>
    </div>
  </div>
  <div class="card">
    <div class="card-title">KIS API 주요 엔드포인트</div>
    <table class="tbl">
      <thead><tr><th>기능</th><th>국내주식</th><th>미국주식</th></tr></thead>
      <tbody>
        <tr><td>현재가</td><td style="color:var(--muted);font-size:11px">/uapi/domestic-stock/v1/quotations/inquire-price</td><td style="color:var(--muted);font-size:11px">/uapi/overseas-price/v1/quotations/price</td></tr>
        <tr><td>매수</td><td style="color:var(--muted);font-size:11px">TTTC0802U (실전) / VTTC0802U (모의)</td><td style="color:var(--muted);font-size:11px">JTTT1002U (실전) / VTTT1002U (모의)</td></tr>
        <tr><td>매도</td><td style="color:var(--muted);font-size:11px">TTTC0801U (실전) / VTTC0801U (모의)</td><td style="color:var(--muted);font-size:11px">JTTT1006U (실전) / VTTT1006U (모의)</td></tr>
        <tr><td>잔고</td><td style="color:var(--muted);font-size:11px">TTTC8434R (실전) / VTTC8434R (모의)</td><td style="color:var(--muted);font-size:11px">TTTS3012R (실전) / VTTS3012R (모의)</td></tr>
      </tbody>
    </table>
    <div class="info-box" style="margin-top:12px">
      🔗 공식 문서: <a href="https://apiportal.koreainvestment.com" target="_blank" style="color:var(--blue)">apiportal.koreainvestment.com</a><br>
      🔗 GitHub 샘플: <a href="https://github.com/koreainvestment/open-trading-api" target="_blank" style="color:var(--blue)">github.com/koreainvestment/open-trading-api</a>
    </div>
  </div>
</div>

</div></div>
<div id="toast"></div>

<script>
// ── 전략 목록 ─────────────────────────────────────────────────────
const STRATS = [
  {id:'momentum',icon:'🚀',title:'모멘텀 전략',sub:'거래량 폭발 + 가격 급등',
   desc:'거래량 급증과 가격 상승을 동시에 포착해 추세 초입에 진입합니다.',active:true},
  {id:'rsi',icon:'📉',title:'RSI 과매도 반등',sub:'RSI 30 이하 → 반등 매수',
   desc:'RSI 30 이하 과매도 시 반등을 노립니다. RSI 50 이상 회복 시 매도.',active:false},
  {id:'bollinger',icon:'📊',title:'볼린저 밴드',sub:'하단 터치 → 반등',
   desc:'볼린저 하단(−2σ) 터치 시 매수, 중심선 도달 시 매도.',active:false},
  {id:'ma_cross',icon:'📈',title:'골든크로스',sub:'5일선이 20일선 상향 돌파',
   desc:'골든크로스 시 매수, 데드크로스 시 매도.',active:false},
  {id:'vwap',icon:'⚖️',title:'VWAP 전략',sub:'가격이 VWAP 아래에서 매수',
   desc:'당일 VWAP 아래에서 매수, 상향 돌파 시 매도.',active:false},
  {id:'gap',icon:'⚡',title:'갭 상승 전략',sub:'시가 갭업 + 거래량 확인',
   desc:'전일 대비 시가 2% 이상 갭업 시 진입.',active:false},
];

let CUR_MKT = 'KR';
let polling  = null;

// ── 탭 / 시장 전환 ───────────────────────────────────────────────
function goTab(n){
  const names=['dash','pick','strat','risk','api','guide'];
  document.querySelectorAll('.tab').forEach((t,i)=>t.classList.toggle('on',names[i]===n));
  document.querySelectorAll('.page').forEach(p=>p.classList.toggle('on',p.id==='pg-'+n));
  if(n==='risk') updateRisk();
  if(n==='pick'){ loadSelectedStocks(); if(!_recItems.length) loadRecommend(); }
}

function setMkt(m){
  CUR_MKT=m;
  document.getElementById('mbt-kr').classList.toggle('on',m==='KR');
  document.getElementById('mbt-us').classList.toggle('on',m==='US');
  loadSelectedStocks();
}

// ── 설정 ─────────────────────────────────────────────────────────
const DEF={
  appkey:'',appsecret:'',account_no:'',account_cd:'01',is_paper:true,market:'KR',
  vol_ratio:3,price_pct:2,budget_pct:10,max_pos:3,tp_pct:1,sl_pct:1,dloss_pct:3,
  trail:false,trail_gap:1.5,tg_token:'',tg_chat:'',
  strategies:{momentum:true,rsi:false,bollinger:false,ma_cross:false,vwap:false,gap:false},
};

async function loadCfg(){
  try{
    const r=await fetch('/api/settings');
    if(!r.ok) throw new Error('status '+r.status);
    return await r.json();
  }catch(e){
    console.warn('loadCfg 실패, 기본값 사용:', e);
    return {...DEF};
  }
}
async function applyToUI(){
  let c;
  try{ c=await loadCfg(); }catch(e){ c={...DEF}; }
  try{
    CUR_MKT=c.market||'KR';
    // 시장 버튼 직접 업데이트 (setMkt 대신 — loadSelectedStocks 중복 방지)
    document.getElementById('mbt-kr').classList.toggle('on',CUR_MKT==='KR');
    document.getElementById('mbt-us').classList.toggle('on',CUR_MKT==='US');
  }catch(e){}
  // API 설정 필드
  const safeSet=(id,val)=>{ const e=document.getElementById(id); if(e) e.value=val||''; };
  const safeChk=(id,val)=>{ const e=document.getElementById(id); if(e) e.checked=!!val; };
  safeSet('a-key',    c.appkey);
  safeSet('a-secret', c.appsecret);
  safeSet('a-acc',    c.account_no);
  safeSet('a-cd',     c.account_cd||'01');
  safeChk('r-paper',  c.is_paper!==false);
  safeChk('r-real',   c.is_paper===false);
  safeSet('a-tgtoken',c.tg_token);
  safeSet('a-tgchat', c.tg_chat);
  // 슬라이더
  const sl=[
    ['s-vol','v-vol',c.vol_ratio||3,v=>v+'x'],
    ['s-price','v-price',c.price_pct||2,v=>v+'%'],
    ['s-budget','v-budget',c.budget_pct||10,v=>v+'%'],
    ['s-maxpos','v-maxpos',c.max_pos||3,v=>v+'종목'],
    ['r-tp','v-tp',c.tp_pct||1,v=>'+'+v+'%'],
    ['r-sl','v-sl',c.sl_pct||1,v=>'-'+v+'%'],
    ['r-dloss','v-dloss',c.dloss_pct||3,v=>'-'+v+'%'],
    ['r-trail-gap','v-trail',c.trail_gap||1.5,v=>v+'%'],
  ];
  sl.forEach(([sid,vid,val,fmt])=>{
    try{
      const e=document.getElementById(sid); if(e) e.value=val;
      const v=document.getElementById(vid); if(v) v.textContent=fmt(val);
    }catch(e){}
  });
  try{ safeChk('r-trail', c.trail); }catch(e){}
  try{
    if(c.strategies) STRATS.forEach(s=>{
      if(c.strategies[s.id]!==undefined) s.active=c.strategies[s.id];
    });
    renderStrats();
  }catch(e){}
  try{ updateRisk(); }catch(e){}
  try{ updateTrailUI(); }catch(e){}
  updateCtrlBar(c);   // 항상 마지막에 실행
  return c;
}

function collectCfg(){
  const strats={};
  STRATS.forEach(s=>strats[s.id]=s.active);
  return {
    appkey    : document.getElementById('a-key').value.trim(),
    appsecret : document.getElementById('a-secret').value.trim(),
    account_no: document.getElementById('a-acc').value.trim(),
    account_cd: document.getElementById('a-cd').value.trim()||'01',
    is_paper  : document.getElementById('r-paper').checked,
    market    : CUR_MKT,
    vol_ratio : parseFloat(document.getElementById('s-vol').value),
    price_pct : parseFloat(document.getElementById('s-price').value),
    budget_pct: parseInt(document.getElementById('s-budget').value),
    max_pos   : parseInt(document.getElementById('s-maxpos').value),
    tp_pct    : parseFloat(document.getElementById('r-tp').value),
    sl_pct    : parseFloat(document.getElementById('r-sl').value),
    dloss_pct : parseFloat(document.getElementById('r-dloss').value),
    trail     : document.getElementById('r-trail').checked,
    trail_gap : parseFloat(document.getElementById('r-trail-gap').value),
    tg_token  : document.getElementById('a-tgtoken').value.trim(),
    tg_chat   : document.getElementById('a-tgchat').value.trim(),
    strategies: strats,
  };
}

async function saveAll(){
  try{
    await fetch('/api/settings',{method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(collectCfg())});
    _lastCfg=null;   // 캐시 무효화 → 다음 tick에서 새로 로드
    toast('💾 저장되었습니다 — 2초 후 자동 반영','ok');
  }catch(e){ toast('⚠ 저장 오류','err'); }
}
async function resetAll(){
  try{
    await fetch('/api/settings',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(DEF)});
    STRATS.forEach((s,i)=>{ s.active=Object.values(DEF.strategies)[i]; });
    _lastCfg=null;
    renderStrats();
    toast('↺ 초기화되었습니다','ok');
  }catch(e){ toast('⚠ 초기화 오류','err'); }
}

// ── 전략 카드 ─────────────────────────────────────────────────────
function renderStrats(){
  document.getElementById('strat-grid').innerHTML=STRATS.map(s=>`
    <div class="sc ${s.active?'active':''}" onclick="toggleS('${s.id}')">
      <div class="sc-head">
        <div class="sc-icon">${s.icon}</div>
        <div><div class="sc-title">${s.title}</div><div class="sc-sub">${s.sub}</div></div>
      </div>
      <div class="sc-toggle">
        <label class="tg-wrap" onclick="event.stopPropagation()">
          <input type="checkbox" ${s.active?'checked':''} onchange="toggleS('${s.id}')">
          <div class="tg-track"></div>
        </label>
      </div>
      <div class="sc-desc">${s.desc}</div>
    </div>`).join('');
}
function toggleS(id){ const s=STRATS.find(x=>x.id===id); if(s)s.active=!s.active; renderStrats(); }

// ── 리스크 시각화 ─────────────────────────────────────────────────
function updateRisk(){
  const tp=parseFloat(document.getElementById('r-tp').value)||1;
  const sl=parseFloat(document.getElementById('r-sl').value)||1;
  document.getElementById('v-tp').textContent='+'+tp.toFixed(1)+'%';
  document.getElementById('v-sl').textContent='-'+sl.toFixed(1)+'%';
  document.getElementById('bar-tp-lbl').textContent='익절 +'+tp.toFixed(1)+'%';
  document.getElementById('bar-sl-lbl').textContent='손절 -'+sl.toFixed(1)+'%';
  const mx=Math.max(tp,sl,2);
  document.getElementById('bar-tp').style.width=Math.min(48,tp/mx*48)+'%';
  document.getElementById('bar-sl').style.width=Math.min(48,sl/mx*48)+'%';
  const rr=(tp/sl).toFixed(2), good=parseFloat(rr)>=1;
  const b=document.getElementById('rr-badge');
  b.textContent='1 : '+rr;
  b.style.background=good?'rgba(39,174,96,.15)':'rgba(192,57,43,.15)';
  b.style.color=good?'var(--green)':'var(--red2)';
  const budget=parseInt(document.getElementById('s-budget')?.value||10);
  const isKr=CUR_MKT==='KR';
  const base=(isKr?10_000_000:10_000)*budget/100;
  const fmt=v=>isKr?'₩'+Math.round(v).toLocaleString():'$'+v.toFixed(2);
  document.getElementById('rr-gain').textContent='+'+fmt(base*tp/100);
  document.getElementById('rr-loss').textContent='-'+fmt(base*sl/100);
  updateCtrlBarRisk(tp,sl);
}
function updateTrailUI(){
  const on=document.getElementById('r-trail').checked;
  document.getElementById('trail-txt').textContent=on?'ON — 고점 대비 손절':'OFF — 고정 손절';
  document.getElementById('trail-wrap').style.opacity=on?1:.35;
}

// ── 컨트롤바 ─────────────────────────────────────────────────────
function updateCtrlBar(c){
  if(!c) return;  // 설정 없으면 스킵
  const mktLabel=CUR_MKT==='KR'?'🇰🇷 한국':'🇺🇸 미국';
  document.getElementById('d-mkt').textContent=mktLabel;
  document.getElementById('d-acc').textContent=c.account_no||'미입력';
  document.getElementById('d-mode').textContent=c.is_paper!==false?'🟡 모의투자':'🔴 실전투자';
  updateCtrlBarRisk(c.tp_pct||1, c.sl_pct||1);
}
function updateCtrlBarRisk(tp,sl){
  document.getElementById('d-tp').textContent='+'+parseFloat(tp).toFixed(1)+'%';
  document.getElementById('d-sl').textContent='-'+parseFloat(sl).toFixed(1)+'%';
}

// ── 봇 제어 ──────────────────────────────────────────────────────
async function startBot(){
  let c;
  try{ c=collectCfg(); }catch(e){ toast('⚠ 설정 읽기 오류','err'); return; }
  if(!c.appkey||!c.appsecret){ toast('⚠ API KEY를 먼저 입력해주세요 (🔑 API 설정)','err'); return; }
  if(!c.account_no){ toast('⚠ 계좌번호를 입력해주세요','err'); return; }
  c.market=CUR_MKT;
  try{
    const r=await fetch('/api/start',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(c)});
    const d=await r.json();
    if(d.ok){ toast('▶ 자동매매 시작','ok'); }
    else toast('⚠ '+(d.error||'오류'),'err');
  }catch(e){ toast('⚠ 서버 연결 오류','err'); }
}
async function stopBot(){
  try{
    await fetch('/api/stop',{method:'POST'});
    toast('⏹ 중단됨','ok');
  }catch(e){ toast('⚠ 중단 오류','err'); }
}
function setRunUI(on){
  try{
    const g=id=>document.getElementById(id);
    if(g('btn-start')) g('btn-start').disabled=on;
    if(g('btn-stop'))  g('btn-stop').disabled=!on;
    const pill=g('pill');
    if(pill) pill.className='pill '+(on?'on':'off');
    const pt=g('pill-txt');
    if(pt) pt.textContent=on?'매매 중':'대기 중';
  }catch(e){}
}
// startPoll/stopPoll은 tick()이 대체하므로 빈 함수로 유지(하위 호환)
function startPoll(){}
function stopPoll(){}

// fetchStatus는 tick()이 대체 — 하위 호환을 위해 빈 함수 유지
function fetchStatus(){ /* tick()이 2초마다 자동 처리 */ }

function renderPos(pos, isKr, sym){
  const pw=document.getElementById('pos-wrap');
  if(!Object.keys(pos).length){ pw.innerHTML='<div class="empty-msg">포지션 없음</div>'; return; }
  pw.innerHTML=`<table class="tbl"><thead><tr>
    <th>종목</th><th>수량</th><th>매수가</th><th>수익률</th>
  </tr></thead><tbody>`+
  Object.entries(pos).map(([code,p])=>{
    const cls=p.pnl_pct>=0?'b-pos':'b-neg', sgn=p.pnl_pct>=0?'+':'';
    const pr=isKr?sym+p.buy_price.toLocaleString():sym+p.buy_price.toFixed(2);
    return `<tr>
      <td><b>${p.name}</b><br><span style="color:var(--hint);font-size:10px">${code}</span></td>
      <td>${p.qty}</td><td>${pr}</td>
      <td><span class="badge ${cls}">${sgn}${(p.pnl_pct||0).toFixed(2)}%</span></td>
    </tr>`;
  }).join('')+`</tbody></table>`;
}

function renderLog(logs){
  document.getElementById('log-box').innerHTML=
    logs.slice(0,100).map(l=>
      `<div class="le"><span class="l-ts">${l.ts}</span>`+
      `<span class="l-lv ${l.lv}">${l.lv}</span>`+
      `<span class="l-msg ${l.lv}">${l.msg}</span></div>`
    ).join('');
}

// ── 토스트 ────────────────────────────────────────────────────────
function toast(msg,t='ok'){
  const el=document.getElementById('toast');
  el.textContent=msg; el.className='show '+t;
  clearTimeout(el._t); el._t=setTimeout(()=>el.className='',2500);
}

// ── 초기화 ────────────────────────────────────────────────────────
// ── 종목 추천 JS ──────────────────────────────────────────────────
let _recItems   = [];   // 전체 추천 목록
let _selStocks  = [];   // 선택된 종목 [{code,name}]

async function loadRecommend(force=false){
  document.getElementById('rec-mkt-lbl').textContent = CUR_MKT==='KR'?'\u{1F1F0}\u{1F1F7} \ud55c\uad6d':'\u{1F1FA}\u{1F1F8} \ubbf8\uad6d';
  document.getElementById('btn-refresh').disabled=true;
  if(force){
    document.getElementById('rec-status').innerHTML='<span class=\"spin\">&#x27F3;</span> \ubd84\uc11d \uc694\uccad \uc911...';
    document.getElementById('rec-grid').innerHTML='';
  }
  try{
    const url='/api/recommend?market='+CUR_MKT+(force?'&force=1':'');
    const r=await fetch(url); const d=await r.json();
    _recItems=d.items||[];
    renderRecGrid();
    if(d.loading){
      document.getElementById('rec-status').innerHTML='<span class=\"spin\">&#x27F3;</span> \ubc31\uadf8\ub77c\uc6b4\ub4dc \ubd84\uc11d \uc911... 3\ucd08 \ud6c4 \uc790\ub3d9 \uac31\uc2e0';
      clearTimeout(window._recPollTimer);
      window._recPollTimer=setTimeout(()=>loadRecommend(false),3000);
    } else {
      clearTimeout(window._recPollTimer);
      document.getElementById('rec-status').textContent=
        _recItems.length?(d.cached?'\u26a1 \uce90\uc2dc':'\u2705 \ubd84\uc11d \uc644\ub8cc')+' \u2014 '+_recItems.length+'\uac1c \uc885\ubaa9':'\ud83d\udcea \uacb0\uacfc \uc5c6\uc74c (\uc7a5 \ub9c8\uac10 \uc2dc\uac04\uc774\uac70\ub098 API \uc624\ub958)';
    }
  }catch(e){
    document.getElementById('rec-status').textContent='\u274c \uc624\ub958: '+e.message;
  }
  document.getElementById('btn-refresh').disabled=false;
}


function renderRecGrid(){
  const grid = document.getElementById('rec-grid');
  // 선택된 필드로 정렬
  const sorted = [..._recItems].sort((a,b)=>{
    const va = a[_sortBy]||0, vb = b[_sortBy]||0;
    return _sortDir==='desc' ? vb-va : va-vb;
  });
  const maxScore = sorted.length ? Math.max(...sorted.map(x=>x.score),1) : 1;
  const selCodes = new Set(_selStocks.map(x=>x.code));
  grid.innerHTML = sorted.slice(0,18).map((it,i)=>{
    const isSel = selCodes.has(it.code);
    const chg   = it.change_pct||0;
    const chgCls= chg>0?'cg':chg<0?'cr':'ct';
    const priceStr = CUR_MKT==='KR'
      ? '₩'+(it.price||0).toLocaleString()
      : '$'+(it.price||0).toFixed(2);
    const volStr = it.volume>=10000000?(it.volume/10000000).toFixed(1)+'천만주'
      :it.volume>=1000000?(it.volume/1000000).toFixed(1)+'백만주'
      :(it.volume||0).toLocaleString()+'주';
    const barW = Math.min(100,Math.round((it.score/maxScore)*100));
    const medal = i===0?'🥇':i===1?'🥈':i===2?'🥉':'#'+(i+1);
    return `<div class="rec-card ${isSel?'sel':''}" onclick="toggleRec('${it.code}','${it.name.replace(/'/g,"\\'")}')">
      <div class="rec-rank">${medal}</div>
      <div class="rec-cb">${isSel?'✓':''}</div>
      <div class="rec-name">${it.name}</div>
      <div class="rec-code">${it.code}</div>
      <div class="rec-price">${priceStr}</div>
      <div class="rec-change ${chgCls}">${chg>=0?'+':''}${chg.toFixed(2)}%</div>
      <div class="rec-reason">${it.reason||''}</div>
      <div style="font-size:10px;color:var(--hint);margin-top:6px">거래량: ${volStr}</div>
      <div class="rec-bar"><div class="rec-bar-fill" style="width:${barW}%"></div></div>
    </div>`;
  }).join('');
}

function toggleRec(code, name){
  const idx = _selStocks.findIndex(x=>x.code===code);
  if(idx>=0) _selStocks.splice(idx,1);
  else _selStocks.push({code,name});
  renderRecGrid();
  updateSelSummary();
}

function updateSelSummary(){
  const el = document.getElementById('sel-summary-txt');
  if(!_selStocks.length){
    el.textContent='선택된 종목 없음 — 추천 목록에서 종목을 선택하면 해당 종목만 자동매매합니다';
  } else {
    el.innerHTML='선택 <b>'+_selStocks.length+'개</b>: '+_selStocks.map(x=>'<b style="color:var(--text)">'+x.name+'</b>').join(', ');
  }
}

async function saveStocks(){
  const r = await fetch('/api/select_stocks',{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({market:CUR_MKT, stocks:_selStocks})});
  const d = await r.json();
  if(d.ok){
    toast(_selStocks.length?'✅ '+d.count+'개 종목 저장됨 — 다음 매매부터 적용':'✅ 종목 선택 해제됨','ok');
  }
}

async function clearStocks(){
  _selStocks=[];
  renderRecGrid();
  updateSelSummary();
  await fetch('/api/clear_stocks',{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({market:CUR_MKT})});
  toast('전체 해제됨','ok');
}

async function loadSelectedStocks(){
  try{
    const c = await loadCfg();
    const key = CUR_MKT==='KR'?'selected_stocks_kr':'selected_stocks_us';
    _selStocks = c[key]||[];
    updateSelSummary();
  }catch(e){ console.warn('loadSelectedStocks 오류:', e); }
}

// ── 종목 추천 정렬 ────────────────────────────────────────────────
let _sortBy  = 'score';
let _sortDir = 'desc';

const _sortFields = {
  score     : '추천점수',
  change_pct: '등락률',
  volume    : '거래량',
  price     : '주가',
};

function setSortBy(field){
  _sortBy = field;
  Object.keys(_sortFields).forEach(k=>{
    const el = document.getElementById('sb-'+k);
    if(el) el.classList.toggle('on', k===field);
  });
  renderRecGrid();
}

function toggleSortDir(){
  _sortDir = _sortDir==='desc' ? 'asc' : 'desc';
  const btn = document.getElementById('sb-dir');
  if(btn) btn.textContent = _sortDir==='desc' ? '▼ 높은순' : '▲ 낮은순';
  renderRecGrid();
}

// ── 전역 설정 캐시 ───────────────────────────────────────────────
let _lastCfg = null;
let _initialized = false;

function _hideOverlay(){
  if(_initialized) return;
  _initialized = true;
  const ov = document.getElementById('init-overlay');
  if(ov){ ov.classList.add('done'); setTimeout(()=>ov.remove(), 600); }
}

// ── 핵심 갱신 함수 (매 2초마다 호출) ─────────────────────────────
async function tick(){
  // 1) 설정 로드 (오류시 기존 캐시 또는 기본값 사용)
  try{
    const r = await fetch('/api/settings');
    _lastCfg = await r.json();
  }catch(e){
    if(!_lastCfg) _lastCfg = {...DEF};
  }

  // 2) 컨트롤바 갱신
  try{
    const c = _lastCfg;
    const mkt = c.market || CUR_MKT || 'KR';
    CUR_MKT = mkt;
    const g = id => document.getElementById(id);
    if(g('mbt-kr')) g('mbt-kr').classList.toggle('on', mkt==='KR');
    if(g('mbt-us')) g('mbt-us').classList.toggle('on', mkt==='US');
    if(g('d-mkt'))  g('d-mkt').textContent  = mkt==='KR'?'🇰🇷 한국':'🇺🇸 미국';
    if(g('d-acc'))  g('d-acc').textContent  = c.account_no||'미입력';
    if(g('d-mode')) g('d-mode').textContent = c.is_paper!==false?'🟡 모의투자':'🔴 실전투자';
    const tp = c.tp_pct||1, sl = c.sl_pct||1;
    if(g('d-tp')) g('d-tp').textContent = '+'+parseFloat(tp).toFixed(1)+'%';
    if(g('d-sl')) g('d-sl').textContent = '-'+parseFloat(sl).toFixed(1)+'%';
  }catch(e){ console.warn('컨트롤바 갱신 오류:', e); }

  // 3) 상태 로드 (대시보드 수치, 로그, 포지션)
  try{
    const r = await fetch('/api/status');
    const d = await r.json();
    const mkt = d.market||CUR_MKT;
    const isKr = mkt==='KR', sym = isKr?'₩':'$';
    const pnl = d.daily_pnl||0, bal = d.balance||0;
    const g = id => document.getElementById(id);
    // 손익 (pnl=0이면 부호 없이 표시)
    const absPnl = isKr ? sym+Math.round(Math.abs(pnl)).toLocaleString() : sym+Math.abs(pnl).toFixed(2);
    const pnlStr = pnl > 0 ? '+'+absPnl : pnl < 0 ? '-'+absPnl : absPnl;
    if(g('d-pnl')){ g('d-pnl').textContent=pnlStr; g('d-pnl').className='stat-val '+(pnl>0?'cg':pnl<0?'cr':'ct'); }
    if(g('d-pos'))    g('d-pos').textContent    = Object.keys(d.positions||{}).length;
    if(g('d-trades')) g('d-trades').textContent = d.trade_count||0;
    if(g('d-bal'))    g('d-bal').textContent    = isKr?sym+(bal||0).toLocaleString():sym+(bal||0).toFixed(2);
    // 포지션 테이블
    renderPos(d.positions||{}, isKr, sym);
    // 로그
    renderLog(d.log||[]);
    // 실행 상태
    const running = d.running||false;
    const startBtn = g('btn-start'), stopBtn = g('btn-stop');
    if(startBtn) startBtn.disabled = running;
    if(stopBtn)  stopBtn.disabled  = !running;
    const pill = g('pill');
    if(pill){ pill.className='pill '+(running?'on':'off'); }
    const pillTxt = g('pill-txt');
    if(pillTxt) pillTxt.textContent = running?'매매 중':'대기 중';
    // 상태 배지
    const sb = g('status-badge'), st = g('status-txt');
    if(sb && st){
      const msg = d.status_msg||'';
      sb.style.display = msg ? 'inline-flex' : 'none';
      st.textContent = msg;
    }
    // 초기 로딩 오버레이 제거
    _hideOverlay();
  }catch(e){ console.warn('상태 갱신 오류:', e); }
}

// ── DOMContentLoaded ──────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', ()=>{
  // 전략 카드 렌더
  try{ renderStrats(); }catch(e){}

  // 설정 UI 선적용 (슬라이더/필드 초기값)
  applyToUI().catch(()=>{});

  // 오버레이 메시지 순차 업데이트 — 연결이 느릴 때 사용자에게 안내
  const msgs = ['서버에 연결 중...','설정 불러오는 중...','UI 초기화 중...'];
  let mi = 0;
  const msgTimer = setInterval(()=>{
    if(_initialized){ clearInterval(msgTimer); return; }
    const el = document.getElementById('init-msg');
    if(el && mi < msgs.length - 1) el.textContent = msgs[++mi];
  }, 800);

  // 첫 tick 즉시 실행
  tick();

  // 이후 2초마다 자동 갱신
  setInterval(tick, 2000);
});
</script>
</body>
</html>"""


# ══════════════════════════════════════════════════════════════════
# HTTP 서버
# ══════════════════════════════════════════════════════════════════
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_): pass

    def send_json(self, data: dict, status=200):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", len(body))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path in ("/", "/index.html"):
            body = HTML.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", len(body))
            self.end_headers()
            self.wfile.write(body)
        elif path == "/api/settings":
            self.send_json(load_cfg())
        elif path == "/api/status":
            self.send_json({**TRADE_STATE})
        elif path == "/api/recommend":
            cfg = load_cfg()
            qs  = self.path[self.path.find("?")+1:] if "?" in self.path else ""
            qp  = dict(p.split("=") for p in qs.split("&") if "=" in p)
            if qp.get("market"):
                cfg["market"] = qp["market"]
            if qp.get("force") == "1":
                _RECOMMEND_CACHE["ts"] = 0      # 캐시 무효화
                _RECOMMEND_STATE["loading"] = False  # 스캔 재시작 허용
            data    = run_recommend(cfg)         # 즉시 반환 (블로킹 없음)
            loading = _RECOMMEND_STATE["loading"]
            cached  = (time.time() - _RECOMMEND_CACHE["ts"] < 290
                       and not loading
                       and bool(data))
            self.send_json({"ok": True, "items": data, "loading": loading, "cached": cached})
        else:
            self.send_response(404); self.end_headers()

    def do_POST(self):
        global _trader_thread
        path   = self.path
        length = int(self.headers.get("Content-Length", 0))
        data   = json.loads(self.rfile.read(length)) if length else {}

        if path == "/api/settings":
            save_cfg(data)
            self.send_json({"ok": True})

        elif path == "/api/start":
            if TRADE_STATE["running"]:
                self.send_json({"ok": False, "error": "이미 실행 중입니다"}); return
            if not data.get("appkey") or not data.get("appsecret"):
                self.send_json({"ok": False, "error": "API KEY를 먼저 입력해주세요"}); return
            if not data.get("account_no"):
                self.send_json({"ok": False, "error": "계좌번호를 입력해주세요"}); return

            # 저장된 선택 종목을 유지하면서 UI 설정값으로 병합
            saved  = load_cfg()
            merged = {**saved, **data}   # UI 값 우선, 선택 종목은 saved에서 유지
            save_cfg(merged)
            TRADE_STATE.update({
                "running":True, "daily_pnl":0.0, "trade_count":0,
                "positions":{}, "log":[], "market": merged.get("market","KR"),
            })
            _trader_thread = threading.Thread(target=trader_loop, args=(merged,), daemon=True)
            _trader_thread.start()
            self.send_json({"ok": True})

        elif path == "/api/stop":
            TRADE_STATE["running"] = False
            self.send_json({"ok": True})
        elif path == "/api/select_stocks":
            # data: {market: "KR"|"US", stocks: [{code,name}]}
            cfg = load_cfg()
            mkt = data.get("market","KR")
            key = "selected_stocks_kr" if mkt=="KR" else "selected_stocks_us"
            cfg[key] = data.get("stocks",[])
            save_cfg(cfg)
            count = len(cfg[key])
            self.send_json({"ok": True, "count": count})
        elif path == "/api/clear_stocks":
            cfg = load_cfg()
            mkt = data.get("market","KR")
            key = "selected_stocks_kr" if mkt=="KR" else "selected_stocks_us"
            cfg[key] = []
            save_cfg(cfg)
            self.send_json({"ok": True})

        else:
            self.send_response(404); self.end_headers()


# ══════════════════════════════════════════════════════════════════
# 진입점
# ══════════════════════════════════════════════════════════════════
if __name__ == "__main__":
    PORT   = 8899
    server = HTTPServer(("127.0.0.1", PORT), Handler)

    print()
    print("=" * 54)
    print("  KIS 한국투자증권 자동매매 서버")
    print("=" * 54)
    print(f"  브라우저: http://127.0.0.1:{PORT}")
    print("  종료: Ctrl+C")
    print("  의존성: pip install requests")
    print("=" * 54)
    print()
    threading.Timer(1.0, lambda: webbrowser.open(f"http://127.0.0.1:{PORT}")).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n서버 종료")
        TRADE_STATE["running"] = False
