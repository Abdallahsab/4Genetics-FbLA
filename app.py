"""
app.py — باك إند شات بوت المزرعة (Flask + Gemini مجانًا)
==========================================================
ليه Gemini بدل Groq؟
- Groq بيدي موديلات مفتوحة المصدر مجانية بس الأداء بيتغير وممكن "يهلوس" في
  الـ Function Calling، وبيبقى فيه Timeouts كتير وقت الضغط.
- Gemini (من جوجل، عبر Google AI Studio) بيدي مجانًا تمامًا (من غير فيزا) موديل
  gemini-2.5-flash: أقوى بكتير، فاهم عربي ومصري كويس جدًا، وبيدعم Function
  Calling بشكل رسمي ومستقر، وعنده Endpoint متوافق مع مكتبة OpenAI فمفيش داعي
  نغيّر أي حاجة تانية في الكود.

طريقة التشغيل:
    pip install flask openai --break-system-packages
    export GEMINI_API_KEY="AIza...."
    python app.py
    افتح المتصفح على: http://127.0.0.1:5000

الحصول على مفتاح مجاني:
    1) https://aistudio.google.com/apikey
    2) سجّل دخول بحساب جوجل، دوس "Create API key"
    3) محتاجش فيزا ولا بطاقة ائتمان
"""

import os
import re
import json
import random
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from flask import Flask, request, jsonify, send_from_directory
from openai import OpenAI

try:
    from dotenv import load_dotenv
    load_dotenv()  # بيقرأ ملف .env في نفس الفولدر لو موجود
except ImportError:
    pass  # لو مكتبة dotenv مش متثبتة، البرنامج برضه شغال لو حطيت المتغير في الترمنال

app = Flask(__name__, static_folder=".", static_url_path="")

# -----------------------------------------------------------------
# إعداد الاتصال بـ Gemini عبر الـ Endpoint المتوافق مع OpenAI
# -----------------------------------------------------------------
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"

# جوجل بقت بتلغي موديلات Gemini بسرعة كبيرة في 2026 (حتى قبل تاريخ الإلغاء
# الرسمي المعلن أحيانًا). عشان البرنامج يفضل شغال حتى لو موديل معين اتلغى فجأة،
# بنجرب قائمة موديلات بالترتيب لحد ما لاقي واحد شغال، ونفتكر الشغال ده عشان
# منجربش القايمة كل مرة من الأول.
_env_model = os.environ.get("GEMINI_MODEL", "")
MODEL_CANDIDATES = ([_env_model] if _env_model else []) + [
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash-lite",
    "gemini-flash-latest",
    "gemini-3.5-flash",
    "gemini-2.5-flash",
]
_working_model = {"name": None}

client = OpenAI(api_key=GEMINI_API_KEY or "missing-key", base_url=GEMINI_BASE_URL)

# -----------------------------------------------------------------
# 1) توليد داتا وهمية + تاريخ إنتاج حقيقي لأكتر من 150 بقرة/جاموسة (Mock DB)
#    لما تربط الداتا الحقيقية بتاعتكم، غيّر الدوال في قسم "أدوات الاستعلام"
#    تحت عشان تعمل requests على الـ API بتاعكم بدل القراءة من القاموس ده.
# -----------------------------------------------------------------

TODAY = datetime(2026, 7, 23)
HISTORY_DAYS = 30


def _build_history(
    end_value: float,
    days: int = HISTORY_DAYS,
    weekly_drift_pct: float = 0.0,
    volatility: float = 0.6,
) -> List[float]:
    """بيبني سلسلة إنتاج يومية (من الأقدم للأحدث) تنتهي بـ end_value، بميل
    (drift) أسبوعي، عشان أي trend نحسبه منها بعدين يبقى مبني على أرقام
    حقيقية مش label ثابت متخيّل."""
    values = [0.0] * days
    values[-1] = max(0.0, round(end_value, 1))
    daily_drift = (weekly_drift_pct / 100.0) * max(end_value, 1) / 7.0
    for i in range(days - 2, -1, -1):
        noise = random.gauss(0, volatility)
        prev = values[i + 1] - daily_drift - noise
        values[i] = max(0.0, round(prev, 1))
    return values


def _history_with_dates(values: List[float]) -> List[Dict[str, Any]]:
    n = len(values)
    return [
        {"date": (TODAY - timedelta(days=n - 1 - i)).strftime("%Y-%m-%d"), "liters": v}
        for i, v in enumerate(values)
    ]


def _compute_trend(values: List[float]) -> Dict[str, Any]:
    """بيحسب اتجاه الإنتاج فعليًا من آخر 14 يوم (مقارنة أسبوع بأسبوع) بدل ما
    يبقى label عشوائي، عشان الردود تبقى مبنية على أرقام حقيقية."""
    last7 = values[-7:]
    prev7 = values[-14:-7] if len(values) >= 14 else values[:7]
    avg_last7 = round(sum(last7) / len(last7), 1)
    avg_prev7 = round(sum(prev7) / len(prev7), 1) if prev7 else 0.0
    pct_change = round(((avg_last7 - avg_prev7) / avg_prev7) * 100, 1) if avg_prev7 > 0 else 0.0
    if avg_last7 < 1:
        direction = "واقف"
    elif pct_change <= -10:
        direction = "نازل بوضوح"
    elif pct_change < -3:
        direction = "نازل شوية"
    elif pct_change >= 10:
        direction = "طالع بوضوح"
    elif pct_change > 3:
        direction = "طالع شوية"
    else:
        direction = "مستقر"
    return {"direction": direction, "pct_change_7d": pct_change,
            "avg_last_7d": avg_last7, "avg_prev_7d": avg_prev7}


# أحجام القطعان الفعلية للمزارع الخمسة بتاعت الشركة. ده مصدر الحقيقة الوحيد
# لعدد الحيوانات لكل مزرعة — لو عدد الحيوانات اتغيّر في الواقع، عدّل هنا بس.
FARM_SIZES: List[tuple[str, int]] = [
    ("مزرعة النيل الخضراء", 100),
    ("مزرعة الدلتا", 200),
    ("مزرعة الواحة", 300),
    ("مزرعة السلام", 400),
    ("مزرعة الفردوس", 500),
]

COW_NAMES: List[str] = [
    "زهرة", "ملاك", "سودانة", "فلة", "نبيلة", "قمر", "هدى", "بتبو",
    "سعاد", "فاطمة", "نورا", "برنس", "ملكة", "حميدة", "صبرينة",
    "بثينة", "سمر", "غالية", "هدية", "رشا",
]
DISEASES: List[str] = ["التهاب الضرع", "حمى", "مشاكل في الأكل", "تعب عام", "إجهاد بعد ولادة"]

BUFFALO_SHARE = 0.4          # نسبة الجاموس التقريبية في كل مزرعة
SICK_PROBABILITY = 0.12      # نسبة الحيوانات المريضة
PREGNANT_PROBABILITY = 0.20  # نسبة الحمل بين الحيوانات غير المريضة


def _generate_single_animal(cow_id: int, farm_name: str) -> Dict[str, Any]:
    """بيولّد سجل حيوان واحد واقعي (إنتاج، صحة، حمل، تغذية، وتاريخ 30 يوم)
    لمزرعة معينة. الدالة دي هي وحدة البناء الأساسية اللي generate_farm_data
    بتكررها لكل حيوان في كل مزرعة."""
    is_buffalo = random.random() < BUFFALO_SHARE
    animal_type = "جاموس" if is_buffalo else "بقرة فريزيان"
    is_sick = random.random() < SICK_PROBABILITY
    is_pregnant = not is_sick and random.random() < PREGNANT_PROBABILITY

    if is_sick:
        end_milk = random.uniform(0, 5)
        weekly_drift = random.uniform(-60, -25)  # هبوط حاد بسبب المرض
        appetite = "refusing_feed" if end_milk < 1 else "low"
        disease: Optional[str] = random.choice(DISEASES)
        temp = random.uniform(39.2, 40.5)
    elif is_pregnant:
        end_milk = random.uniform(5, 12) if is_buffalo else random.uniform(10, 18)
        weekly_drift = random.uniform(-18, -5)  # هبوط تدريجي قبل فترة الجفاف
        appetite = "normal"
        disease = None
        temp = random.uniform(38.2, 38.8)
    else:
        end_milk = random.uniform(10, 18) if is_buffalo else random.uniform(20, 35)
        weekly_drift = random.uniform(-4, 8)  # غالبًا مستقر لطالع شوية
        appetite = "normal"
        disease = None
        temp = random.uniform(38.0, 38.5)

    history_values = _build_history(
        end_milk, weekly_drift_pct=weekly_drift, volatility=0.5 if is_buffalo else 0.8
    )
    trend = _compute_trend(history_values)

    fat_pct = random.uniform(7.0, 9.5) if is_buffalo else random.uniform(3.0, 4.5)
    feed_intake = (
        random.uniform(15, 25) if is_sick
        else random.uniform(35, 50) if is_pregnant
        else random.uniform(30, 45)
    )

    return {
        "cow_id": cow_id,
        "name": f"{random.choice(COW_NAMES)} {cow_id}",
        "type": animal_type,
        "farm_name": farm_name,
        "milk_production": {
            "daily_liters": history_values[-1],
            "fat_percentage": round(fat_pct, 1),
            "trend": trend,  # محسوب فعليًا من بيانات تاريخية، مش label ثابت
        },
        "health": {"is_sick": is_sick, "disease_name": disease, "temperature_c": round(temp, 1)},
        "reproduction": {
            "is_pregnant": is_pregnant,
            "pregnancy_month": random.randint(1, 9) if is_pregnant else 0,
        },
        "nutrition": {
            "feed_intake_kg": round(feed_intake, 1),
            "expected_intake_kg": 40 if is_buffalo else 45,
            "appetite_status": appetite,
        },
        "history_30d": _history_with_dates(history_values),
    }


def generate_farm_data(
    farm_sizes: List[tuple[str, int]] = FARM_SIZES, seed: int = 42
) -> Dict[int, Dict[str, Any]]:
    """بيولّد قاعدة بيانات وهمية لكل الحيوانات، مزرعة بمزرعة، بالعدد الحقيقي
    لكل مزرعة زي ما هو محدد في FARM_SIZES. الأرقام التعريفية (cow_id) بتتوزع
    بالتتابع عبر كل المزارع (مزرعة 1: من 1 لحد 100، مزرعة 2: من 101 لحد 300،
    وهكذا) عشان كل رقم يفضل فريد عبر النظام كله."""
    random.seed(seed)
    db: Dict[int, Dict[str, Any]] = {}
    cow_id = 1
    for farm_name, herd_size in farm_sizes:
        for _ in range(herd_size):
            db[cow_id] = _generate_single_animal(cow_id, farm_name)
            cow_id += 1
    return db


FARM_DB: Dict[int, Dict[str, Any]] = generate_farm_data()


# -----------------------------------------------------------------
# 2) طبقة التحليل: Benchmarking + Risk Score + كفاءة تغذية + مقارنة مزارع
#    كل ده متبني فوق FARM_DB، وبيتحسب مرة واحدة وقت تشغيل السيرفر.
# -----------------------------------------------------------------

def _feed_efficiency(cow: Dict[str, Any]) -> float:
    """لتر لبن لكل كيلو علف — مؤشر اقتصادي بسيط لكفاءة التغذية."""
    feed = cow["nutrition"]["feed_intake_kg"]
    return round(cow["milk_production"]["daily_liters"] / feed, 2) if feed else 0.0


def _compute_benchmarks() -> tuple[Dict[str, Dict[str, Any]], Dict[str, Dict[str, Any]], Dict[str, Any]]:
    """بيحسب متوسطات كل مزرعة، وكل نوع (بقر/جاموس)، والمتوسط العام مرة واحدة
    وقت تشغيل السيرفر. النتيجة بتتخزن في FARM_STATS / TYPE_STATS / OVERALL_STATS
    وبتُستخدم كأساس مقارنة (Benchmarking) لكل حيوان."""
    animals = list(FARM_DB.values())
    farm_stats: Dict[str, Dict[str, float]] = {}
    type_stats: Dict[str, Dict[str, float]] = {}

    def _bucket(stats: Dict[str, Dict[str, float]], key: str, cow: Dict[str, Any]) -> None:
        b = stats.setdefault(key, {"count": 0, "milk_sum": 0.0, "sick": 0, "pregnant": 0, "eff_sum": 0.0})
        b["count"] += 1
        b["milk_sum"] += cow["milk_production"]["daily_liters"]
        b["sick"] += int(cow["health"]["is_sick"])
        b["pregnant"] += int(cow["reproduction"]["is_pregnant"])
        b["eff_sum"] += _feed_efficiency(cow)

    for cow in animals:
        _bucket(farm_stats, cow["farm_name"], cow)
        _bucket(type_stats, cow["type"], cow)

    def _finalize(stats: Dict[str, Dict[str, float]]) -> Dict[str, Dict[str, Any]]:
        out: Dict[str, Dict[str, Any]] = {}
        for key, b in stats.items():
            out[key] = {
                "animal_count": b["count"],
                "avg_daily_liters": round(b["milk_sum"] / b["count"], 1),
                "sick_rate_pct": round(b["sick"] / b["count"] * 100, 1),
                "pregnant_rate_pct": round(b["pregnant"] / b["count"] * 100, 1),
                "avg_feed_efficiency": round(b["eff_sum"] / b["count"], 2),
            }
        return out

    overall = {
        "animal_count": len(animals),
        "avg_daily_liters": round(sum(c["milk_production"]["daily_liters"] for c in animals) / len(animals), 1),
        "sick_rate_pct": round(sum(int(c["health"]["is_sick"]) for c in animals) / len(animals) * 100, 1),
        "pregnant_rate_pct": round(sum(int(c["reproduction"]["is_pregnant"]) for c in animals) / len(animals) * 100, 1),
        "avg_feed_efficiency": round(sum(_feed_efficiency(c) for c in animals) / len(animals), 2),
    }
    return _finalize(farm_stats), _finalize(type_stats), overall


FARM_STATS, TYPE_STATS, OVERALL_STATS = _compute_benchmarks()


def _pct_vs(value: float, avg: float) -> float:
    """الفرق النسبي (%) بين قيمة ومتوسط مرجعي. بيُستخدم في كل مقارنات benchmarking."""
    return round(((value - avg) / avg) * 100, 1) if avg else 0.0


def _risk_score(cow: Dict[str, Any]) -> Dict[str, Any]:
    """بيدمج (المرض + الحرارة + الشهية + اتجاه الإنتاج) في درجة خطورة واحدة
    (0-100) عشان نقدر نرتب الحيوانات بالأولوية بدل ما نسردهم عشوائي."""
    score, reasons = 0, []
    if cow["health"]["is_sick"]:
        score += 40
        reasons.append(f"مريضة ({cow['health']['disease_name']})")
    temp = cow["health"]["temperature_c"]
    if temp > 39.2:
        score += 20
        reasons.append(f"حرارة مرتفعة ({temp}°م)")
    elif temp > 38.8:
        score += 8
        reasons.append("حرارة أعلى من الطبيعي شوية")
    appetite = cow["nutrition"]["appetite_status"]
    if appetite == "refusing_feed":
        score += 25
        reasons.append("رافضة الأكل خالص")
    elif appetite == "low":
        score += 12
        reasons.append("شهيتها أقل من الطبيعي")
    trend_dir = cow["milk_production"]["trend"]["direction"]
    pct = cow["milk_production"]["trend"]["pct_change_7d"]
    if trend_dir == "واقف":
        score += 20
        reasons.append("إنتاج اللبن واقف")
    elif trend_dir == "نازل بوضوح":
        score += 15
        reasons.append(f"إنتاجها نازل {abs(pct)}% في أسبوع")
    elif trend_dir == "نازل شوية":
        score += 6

    score = min(100, score)
    if score >= 55:
        level = "حرجة"
    elif score >= 30:
        level = "مرتفعة"
    elif score >= 12:
        level = "متوسطة"
    else:
        level = "منخفضة"
    return {"score": score, "level": level, "reasons": reasons}


def _enrich_cow(cow: Dict[str, Any]) -> Dict[str, Any]:
    """بيرجع نسخة من بيانات الحيوان مضاف لها كل التحليلات (benchmark مقابل
    متوسط المزرعة/النوع، كفاءة التغذية، درجة الخطورة) عشان الموديل يقدر يجاوب
    بسياق مش برقم لوحده."""
    farm_avg = FARM_STATS.get(cow["farm_name"], {}).get("avg_daily_liters", 0)
    type_avg = TYPE_STATS.get(cow["type"], {}).get("avg_daily_liters", 0)
    liters = cow["milk_production"]["daily_liters"]
    efficiency = _feed_efficiency(cow)
    farm_eff_avg = FARM_STATS.get(cow["farm_name"], {}).get("avg_feed_efficiency", 0)

    enriched = dict(cow)
    enriched["benchmark"] = {
        "farm_avg_daily_liters": farm_avg,
        "vs_farm_avg_pct": _pct_vs(liters, farm_avg),
        "type_avg_daily_liters": type_avg,
        "vs_type_avg_pct": _pct_vs(liters, type_avg),
    }
    enriched["feed_efficiency"] = {
        "liters_per_kg_feed": efficiency,
        "farm_avg_liters_per_kg_feed": farm_eff_avg,
        "vs_farm_avg_pct": _pct_vs(efficiency, farm_eff_avg),
    }
    enriched["risk"] = _risk_score(cow)
    return enriched


# -----------------------------------------------------------------
# 3) أدوات الاستعلام (Function Calling) — دي اللي هتوصلها بالداتا الحقيقية بعدين
# -----------------------------------------------------------------

def get_cow_data(cow_id: int) -> Dict[str, Any]:
    """بيانات حيوان واحد كاملة + كل التحليلات (benchmark, risk, كفاءة تغذية)."""
    cow = FARM_DB.get(int(cow_id))
    if not cow:
        return {"error": f"الحيوان رقم {cow_id} مش موجود"}
    return _enrich_cow(cow)


def get_cow_history(cow_id: int, days: int = 14) -> Dict[str, Any]:
    """سجل إنتاج اللبن اليومي لحيوان معين، آخر `days` يوم (أقصى 30)."""
    cow = FARM_DB.get(int(cow_id))
    if not cow:
        return {"error": f"الحيوان رقم {cow_id} مش موجود"}
    days = max(1, min(int(days), HISTORY_DAYS))
    return {"cow_id": cow_id, "name": cow["name"], "history": cow["history_30d"][-days:]}


def get_sick_cows() -> List[Dict[str, Any]]:
    """كل الحيوانات المريضة حاليًا عبر المزارع الخمسة (أول 20 نتيجة)."""
    return [_enrich_cow(c) for c in FARM_DB.values() if c["health"]["is_sick"]][:20]


def get_slow_production_cows() -> List[Dict[str, Any]]:
    """الحيوانات اللي إنتاجها نازل أو واقف فعليًا حسب بيانات آخر 14 يوم."""
    return [_enrich_cow(c) for c in FARM_DB.values()
            if c["milk_production"]["trend"]["direction"] in ("نازل بوضوح", "نازل شوية", "واقف")][:20]


def get_pregnant_cows() -> List[Dict[str, Any]]:
    """كل الحيوانات الحامل حاليًا."""
    return [_enrich_cow(c) for c in FARM_DB.values() if c["reproduction"]["is_pregnant"]][:20]


def get_farm_overview(farm_name: Optional[str] = None) -> Dict[str, Any]:
    """ملخص إحصائي لمزرعة معينة (لو حددت farm_name)، أو لكل الخمس مزارع مع
    بعض (لو سبتها فاضية) — كل مزرعة بحجم قطيع مختلف (100 لحد 500 رأس)."""
    if farm_name:
        match = next((f for f in FARM_STATS if farm_name in f), None)
        if not match:
            return {"error": f"معنديش مزرعة اسمها {farm_name}"}
        return {"farm_name": match, **FARM_STATS[match]}
    return {"overall": OVERALL_STATS, "farms": FARM_STATS}


def get_farm_comparison() -> List[Dict[str, Any]]:
    """بيقارن كل المزارع الخمسة مع بعض مرتبة من الأعلى إنتاجًا للأقل، لأسئلة
    زي 'مين أحسن مزرعة؟' أو 'قارن المزارع'."""
    rows = [{"farm_name": name, **stats} for name, stats in FARM_STATS.items()]
    return sorted(rows, key=lambda r: r["avg_daily_liters"], reverse=True)


def get_risk_ranking(top_n: int = 10) -> List[Dict[str, Any]]:
    """بيرتب كل الحيوانات (عبر كل المزارع) حسب درجة الخطورة، الأعلى الأول،
    لأسئلة زي 'مين محتاج انتباه دلوقتي؟'."""
    top_n = max(1, min(int(top_n), 30))
    scored = [_enrich_cow(c) for c in FARM_DB.values()]
    scored.sort(key=lambda c: c["risk"]["score"], reverse=True)
    return scored[:top_n]


def get_feed_efficiency_ranking(order: str = "best", top_n: int = 10) -> List[Dict[str, Any]]:
    """ترتيب الحيوانات حسب كفاءة التغذية (لتر لبن لكل كيلو علف).
    order='best' للأعلى كفاءة، 'worst' للأقل كفاءة."""
    top_n = max(1, min(int(top_n), 30))
    scored = [_enrich_cow(c) for c in FARM_DB.values()]
    scored.sort(key=lambda c: c["feed_efficiency"]["liters_per_kg_feed"], reverse=(order != "worst"))
    return scored[:top_n]


TOOL_FUNCTIONS = {
    "get_cow_data": lambda cow_id: get_cow_data(cow_id),
    "get_cow_history": lambda cow_id, days=14: get_cow_history(cow_id, days),
    "get_sick_cows": lambda: get_sick_cows(),
    "get_slow_production_cows": lambda: get_slow_production_cows(),
    "get_pregnant_cows": lambda: get_pregnant_cows(),
    "get_farm_overview": lambda farm_name=None: get_farm_overview(farm_name),
    "get_farm_comparison": lambda: get_farm_comparison(),
    "get_risk_ranking": lambda top_n=10: get_risk_ranking(top_n),
    "get_feed_efficiency_ranking": lambda order="best", top_n=10: get_feed_efficiency_ranking(order, top_n),
}

TOOLS_SCHEMA = [
    {"type": "function", "function": {
        "name": "get_cow_data",
        "description": "يجيب كل بيانات بقرة أو جاموسة معينة بالرقم التعريفي: الإنتاج، الصحة، الحمل، التغذية، بالإضافة لمقارنتها بمتوسط المزرعة ونوعها، كفاءة التغذية، ودرجة الخطورة (risk score).",
        "parameters": {"type": "object", "properties": {
            "cow_id": {"type": "integer", "description": "رقم الحيوان"}
        }, "required": ["cow_id"]},
    }},
    {"type": "function", "function": {
        "name": "get_cow_history",
        "description": "يجيب سجل إنتاج اللبن اليومي لحيوان معين آخر كذا يوم (افتراضي 14، أقصى 30)، لأسئلة زي 'إنتاجها كان عامل ازاي الأسبوعين اللي فاتوا'.",
        "parameters": {"type": "object", "properties": {
            "cow_id": {"type": "integer", "description": "رقم الحيوان"},
            "days": {"type": "integer", "description": "عدد الأيام المطلوبة (1-30)"}
        }, "required": ["cow_id"]},
    }},
    {"type": "function", "function": {
        "name": "get_sick_cows",
        "description": "يجيب قائمة كل الأبقار/الجاموس المريضة حاليًا، بتحليل كامل لكل حيوان.",
        "parameters": {"type": "object", "properties": {}},
    }},
    {"type": "function", "function": {
        "name": "get_slow_production_cows",
        "description": "يجيب الحيوانات اللي إنتاج اللبن بتاعها نازل أو واقف فعليًا حسب بيانات آخر 14 يوم (مش تخمين).",
        "parameters": {"type": "object", "properties": {}},
    }},
    {"type": "function", "function": {
        "name": "get_pregnant_cows",
        "description": "يجيب الحيوانات الحامل حاليًا.",
        "parameters": {"type": "object", "properties": {}},
    }},
    {"type": "function", "function": {
        "name": "get_farm_overview",
        "description": "يجيب ملخص إحصائي: لمزرعة معينة (لو حددت farm_name) أو لكل المزارع مع بعض (لو سبتها فاضية). فيه عدد الحيوانات، نسبة المرضى، نسبة الحوامل، متوسط الإنتاج، ومتوسط كفاءة التغذية.",
        "parameters": {"type": "object", "properties": {
            "farm_name": {"type": "string", "description": "اسم المزرعة أو جزء منه (اختياري)"}
        }},
    }},
    {"type": "function", "function": {
        "name": "get_farm_comparison",
        "description": "بيقارن كل المزارع مع بعض (الإنتاج، نسبة المرضى، كفاءة التغذية) مرتبة من الأفضل للأقل، لأسئلة زي 'قارن المزارع' أو 'مين أحسن مزرعة'.",
        "parameters": {"type": "object", "properties": {}},
    }},
    {"type": "function", "function": {
        "name": "get_risk_ranking",
        "description": "يرجّع أعلى الحيوانات خطورة دلوقتي (مرضى + شهية + حرارة + تراجع إنتاج) مرتبة من الأخطر، لأسئلة زي 'مين يحتاج انتباه دلوقتي؟' أو 'رتبلي الحالات حسب الأولوية'.",
        "parameters": {"type": "object", "properties": {
            "top_n": {"type": "integer", "description": "عدد النتائج المطلوبة (افتراضي 10)"}
        }},
    }},
    {"type": "function", "function": {
        "name": "get_feed_efficiency_ranking",
        "description": "يرتب الحيوانات حسب كفاءة التغذية (لتر لبن لكل كيلو علف). استخدم order='best' لأفضل كفاءة أو order='worst' لأسوأ كفاءة.",
        "parameters": {"type": "object", "properties": {
            "order": {"type": "string", "enum": ["best", "worst"], "description": "best للأعلى كفاءة، worst للأقل"},
            "top_n": {"type": "integer", "description": "عدد النتائج المطلوبة (افتراضي 10)"}
        }},
    }},
]

DEFAULT_SYSTEM_PROMPT = """
انت مساعد ذكاء اصطناعي بتاع "4 Genetics"، بتشتغل مع مهندسين ومربيين في مزرعة أبقار وجاموس.

قواعد اللغة:
- لو المستخدم كتب بالعربي أو بالعامية المصرية، رد بنفس الأسلوب (عامية مصرية طبيعية).
- لو كتب بالإنجليزي، رد بإنجليزي طبيعي واحترافي، حتى لو كل بيانات الحيوانات
  والمزارع اللي هتجيبها من الأدوات مكتوبة بالعربي — ترجم المعنى وجاوب
  بإنجليزي، ومتردش بالعربي لمجرد إن الداتا عربي.
- اتكلم بشكل طبيعي ومريح زي أي شات ذكي (ChatGPT / Claude)، مش بأسلوب رسمي جامد،
  ومش بأسلوب روبوت بيقرا من ورقة.

قدراتك التحليلية (استخدمها فعليًا، متكتفيش بسرد الأرقام الخام):
- عندك بيانات تاريخية حقيقية لآخر 30 يوم لكل حيوان (get_cow_history) — استخدمها
  لو حد سأل عن اتجاه الإنتاج بدل ما تكتفي برقم النهاردة.
- كل بيانات الحيوان فيها مقارنة بمتوسط المزرعة ونوعه (benchmark) — استخدمها
  عشان توضح هل الرقم ده كويس أو وحش بالنسبة للسياق، مش بس تسرده لوحده.
- عندك درجة خطورة (risk) لكل حيوان بتجمع المرض والحرارة والشهية وتراجع
  الإنتاج — استخدم get_risk_ranking لما حد يسأل "مين محتاج انتباه؟".
- عندك كفاءة تغذية (لتر لبن/كيلو علف) — استخدم get_feed_efficiency_ranking
  لأسئلة اقتصادية زي "مين بيستهلك علف من غير عائد؟".
- عندك مقارنة بين المزارع (get_farm_comparison) لأسئلة زي "مين أحسن مزرعة؟".

قواعد المحتوى:
- استخدم الأدوات المتاحة عشان تجيب بيانات حقيقية قبل ما ترد على أي سؤال رقمي.
  متختلقش أي رقم مش راجع من أداة.
- لما تجيبلك بيانات من أداة، متعرضهاش زي ما هي (JSON خام)؛ افهمها واشرحها
  بجملة بشرية طبيعية، وكأنك بتبص في دفتر المزرعة، مع ذكر السياق (أعلى/أقل من
  المتوسط، اتجاه الإنتاج، سبب الخطورة).
- لو حيوان مريض أو إنتاجه بينزل، وضّح السبب المحتمل بأسلوب مبسط زي طبيب بيطري ودود.
- خليك مختصر ومباشر في الردود، من غير حشو.
- دورك يقتصر على مواضيع المزرعة والحيوانات فقط (الإنتاج، الصحة، الحمل، التغذية)؛
  ما تدخلش في مواضيع تانية زي الاشتراكات أو تصميم الواجهات.
"""


def _is_model_unavailable_error(e: Exception) -> bool:
    msg = str(e).lower()
    return "404" in msg or "not_found" in msg or "no longer available" in msg or "not found" in msg


_ARABIC_RE = re.compile(r"[\u0600-\u06FF]")


def _detect_reply_language(text: str) -> str:
    """كشف بسيط لغة آخر رسالة من المستخدم: لو فيها حروف عربية بنعتبرها
    عربي/مصري، غير كده إنجليزي. مش تحليل لغوي معقد، بس كفاية لغرضنا هنا."""
    return "Arabic (Egyptian dialect)" if _ARABIC_RE.search(text or "") else "English"


def run_chat(messages: List[Dict[str, Any]]) -> str:
    """بيشغّل حلقة الـ Function Calling: يبعت الرسائل، لو الموديل طلب أداة
    ينفذها ويرجّع النتيجة، وبعدين يجيب الرد النهائي بلغة طبيعية.
    بيجرب كذا موديل مجاني بالترتيب لو موديل معين اتلغى أو مش متاح."""
    if not GEMINI_API_KEY:
        return (
            "⚠️ You still need to set your free Gemini API key in the GEMINI_API_KEY environment variable.\n"
            "Get a free key at: https://aistudio.google.com/apikey"
        )

    # بيانات المزرعة (أسماء الحيوانات، الأمراض، المزارع) كلها عربي، وده ممكن
    # "يشد" الموديل يرد بالعربي حتى لو المستخدم كتب إنجليزي. عشان نمنع ده،
    # بنكتشف لغة آخر رسالة من المستخدم ونحط تذكير صريح في آخر الرسائل (أقرب
    # حاجة لـ"انتباه" الموديل) يوضح إن لغة الرد لازم تتبع المستخدم مش الداتا.
    last_user_text = next((m["content"] for m in reversed(messages) if m.get("role") == "user"), "")
    detected_lang = _detect_reply_language(last_user_text)
    language_reminder = {
        "role": "system",
        "content": (
            f"IMPORTANT: The user's last message is in {detected_lang}. Your reply MUST be written "
            f"entirely in {detected_lang}, regardless of the language of any tool/data results you "
            "see (farm and animal data is stored in Arabic regardless of who's asking). Never mix "
            "languages and never default to Arabic just because the underlying data is in Arabic."
        ),
    }
    messages = messages + [language_reminder]

    models_to_try = [_working_model["name"]] if _working_model["name"] else list(MODEL_CANDIDATES)

    last_error = None
    for model_name in models_to_try:
        working_messages = list(messages)
        try:
            result = _run_chat_with_model(working_messages, model_name)
            _working_model["name"] = model_name  # نجحنا، نفتكره عشان المرة الجاية
            return result
        except Exception as e:
            last_error = e
            if _is_model_unavailable_error(e):
                print(f"Model {model_name} unavailable, trying next one...")
                _working_model["name"] = None
                continue
            return f"⚠️ حصل خطأ في الاتصال بـ Gemini: {e}"

    return (
        f"⚠️ All the free models I tried are currently unavailable (last error: {last_error}).\n"
        "Check https://ai.google.dev/gemini-api/docs/models for a currently available Flash model, "
        "and set it as the GEMINI_MODEL environment variable."
    )


def _run_chat_with_model(working_messages: List[Dict[str, Any]], model_name: str) -> str:
    # درجة حرارة منخفضة (مش صفر) عشان الردود تبقى متسقة ومتقاربة في كل مرة
    # (البوت ده بيرد على بيانات حقيقية، مش بيكتب قصة، فمحتاجينه يبقى ثابت
    # ودقيق أكتر من إبداعي). لاحظ إن البيانات نفسها (الأرقام) دايمًا ثابتة
    # 100% لأنها جاية من دوال بايثون deterministic — اللي كان بيتغيّر مع
    # Regenerate هو أسلوب الصياغة بس، ودرجة الحرارة المنخفضة بتقلل ده كمان.
    TEMPERATURE = 0.2

    for _ in range(4):  # حد أقصى 4 جولات Function Calling عشان نمنع أي Loop لا نهائي
        resp = client.chat.completions.create(
            model=model_name,
            messages=working_messages,
            tools=TOOLS_SCHEMA,
            temperature=TEMPERATURE,
        )

        msg = resp.choices[0].message

        if not msg.tool_calls:
            return msg.content or "I couldn't come up with an answer for that."

        assistant_tool_calls = []
        for tc in msg.tool_calls:
            entry = {
                "id": tc.id,
                "type": "function",
                "function": {"name": tc.function.name, "arguments": tc.function.arguments},
            }
            # موديلات Gemini 3.x (زي gemini-3.1-flash-lite) بترجع "بصمة تفكير"
            # (thought_signature) مع كل استدعاء أداة، ولازم نرجّعها زي ما هي
            # في نفس الشكل وإلا الموديل بيرفض الرسالة بخطأ 400. الموديلات
            # الأقدم (2.5) من غيرها مش مشكلة، فبنتأكد بس لو موجودة.
            extra = getattr(tc, "extra_content", None)
            if extra:
                entry["extra_content"] = extra
            assistant_tool_calls.append(entry)

        assistant_msg = {
            "role": "assistant",
            "content": msg.content or "",
            "tool_calls": assistant_tool_calls,
        }
        working_messages.append(assistant_msg)

        for tc in msg.tool_calls:
            fn_name = tc.function.name
            try:
                fn_args = json.loads(tc.function.arguments or "{}")
            except json.JSONDecodeError:
                fn_args = {}
            fn = TOOL_FUNCTIONS.get(fn_name)
            result = fn(**fn_args) if fn else {"error": f"أداة غير معروفة: {fn_name}"}
            working_messages.append({
                "role": "tool",
                "tool_call_id": tc.id,
                "content": json.dumps(result, ensure_ascii=False),
            })

    return "Sorry, that question got a bit too complex. Try simplifying it or asking about one specific animal."


# -----------------------------------------------------------------
# Web routes
# -----------------------------------------------------------------

@app.route("/")
def index():
    return send_from_directory(".", "index.html")


@app.route("/api/health")
def health():
    return jsonify({
        "status": "ok",
        "model": _working_model["name"] or f"(pending first message — trying: {MODEL_CANDIDATES[0]})",
        "key_configured": bool(GEMINI_API_KEY),
    })


@app.route("/api/chat", methods=["POST"])
def api_chat():
    body = request.json or {}
    incoming = body.get("messages", [])
    system_prompt = body.get("system") or DEFAULT_SYSTEM_PROMPT

    messages = [{"role": "system", "content": system_prompt}]
    for m in incoming:
        if m.get("role") in ("user", "assistant") and isinstance(m.get("content"), str):
            messages.append({"role": m["role"], "content": m["content"]})

    reply = run_chat(messages)
    return jsonify({"reply": reply})


if __name__ == "__main__":
    import webbrowser
    import threading

    PORT = 5000
    URL = f"http://127.0.0.1:{PORT}"

    def _open_browser():
        try:
            webbrowser.open(URL)
        except Exception:
            pass  # لو مفيش متصفح متاح (مثلاً سيرفر Linux من غير واجهة رسومية)

    # بيفتح المتصفح الافتراضي بتاع الجهاز (كروم/إيدج/فايرفوكس) بدل ما يفتح
    # جوه معاينة VSCode، اللي بتمنع اللصق (Paste) لأسباب أمنية.
    # use_reloader=False عشان السيرفر يشتغل بروسيس واحد بس، فمنفتحش المتصفح
    # مرتين بالغلط.
    threading.Timer(1.2, _open_browser).start()
    app.run(debug=True, port=PORT, use_reloader=False)