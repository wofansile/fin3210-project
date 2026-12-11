"""Project-specific five-band risk rubric. Experience is educational context only."""
from math import floor

from backend.app.finance.market import FinanceError

RISK_NAMES = {
    1: {"en": "Conservative", "zh": "保守型"},
    2: {"en": "Moderately Conservative", "zh": "谨慎型"},
    3: {"en": "Balanced", "zh": "稳健型"},
    4: {"en": "Growth", "zh": "成长型"},
    5: {"en": "Aggressive", "zh": "进取型"},
}

# Each question's five choices map to 0–100 in 25-point increments.
DEFINITIONS = [
    ("horizon", 20, "capacity", "How long can you leave this money invested?", "这笔资金可以投资多久？",
     ["Under 1 year", "1–3 years", "3–5 years", "5–10 years", "Over 10 years"],
     ["不足 1 年", "1–3 年", "3–5 年", "5–10 年", "超过 10 年"]),
    ("objective", 10, "tolerance", "What matters most for this investment?", "这笔投资最重要的目标是什么？",
     ["Preserve capital", "Stable growth", "Balance growth and stability", "Build long-term wealth", "Pursue higher growth"],
     ["保全本金", "稳定增长", "兼顾增长与稳定", "积累长期财富", "追求更高增长"]),
    ("loss", 25, "tolerance", "What temporary decline could you tolerate?", "你可以承受多大的暂时性下跌？",
     ["0%", "Up to 5%", "Up to 10%", "Up to 20%", "More than 20%"],
     ["0%", "最多 5%", "最多 10%", "最多 20%", "超过 20%"]),
    ("reaction", 10, "tolerance", "If your $10,000 falls to $9,000 in one month, what would you do?", "若 10,000 美元一个月内跌到 9,000 美元，你会怎么做？",
     ["Sell everything", "Sell part", "Wait and review", "Stay with the plan", "Consider adding"],
     ["全部卖出", "卖出部分", "等待并复盘", "坚持计划", "考虑加仓"]),
    ("tradeoff", 10, "tolerance", "Which one-year range would you be most comfortable with?", "以下哪种一年期盈亏范围你最能接受？",
     ["−1% to +2%", "−5% to +6%", "−10% to +12%", "−20% to +25%", "−35% to +45%"],
     ["−1% 至 +2%", "−5% 至 +6%", "−10% 至 +12%", "−20% 至 +25%", "−35% 至 +45%"]),
    ("swings", 8, "tolerance", "How would frequent price swings affect your plan?", "价格频繁波动会如何影响你的计划？",
     ["I would stop investing", "I would cut exposure", "I would review the plan", "I would usually stay invested", "I would follow my long-term plan"],
     ["我会停止投资", "我会减少仓位", "我会重新审视计划", "我通常会继续持有", "我会遵循长期计划"]),
    ("withdrawal", 17, "capacity", "How likely are you to need this money early?", "你提前动用这笔钱的可能性有多高？",
     ["Very likely", "Likely", "Possible", "Unlikely", "Very unlikely"],
     ["非常可能", "可能", "有可能", "不太可能", "极不可能"]),
    ("principal", 0, "tolerance", "Which statement describes your view of principal losses?", "以下哪项最符合你对本金损失的看法？",
     ["I cannot accept any loss", "I can accept a small loss", "I can accept a moderate loss", "I can accept a significant loss", "I can accept a large loss for uncertain upside"],
     ["不能接受任何损失", "接受小额损失", "接受中等损失", "接受显著损失", "为不确定的上行空间接受较大损失"]),
    ("experience", 0, "education", "Which best describes your investing experience?", "哪项最符合你的投资经验？",
     ["Brand new", "Have read about investing", "Have practiced virtually", "Have invested before", "Comfortable with portfolio concepts"],
     ["刚开始了解", "阅读过投资资料", "有虚拟投资经验", "有真实投资经验", "熟悉投资组合概念"]),
]

CAP_REASONS = {
    "capital": {"en": "Zero loss tolerance caps the profile at C1. Market investments can lose principal.", "zh": "零亏损容忍度将风险等级限制在 C1。市场投资仍可能损失本金。"},
    "loss5": {"en": "A loss tolerance of up to 5% caps the profile at C2.", "zh": "最多承受 5% 亏损时，风险等级最高为 C2。"},
    "loss10": {"en": "A loss tolerance of up to 10% caps the profile at C3.", "zh": "最多承受 10% 亏损时，风险等级最高为 C3。"},
    "year": {"en": "A horizon under one year caps the profile at C2.", "zh": "期限不足一年时，风险等级最高为 C2。"},
    "liquidity": {"en": "A short horizon and likely early withdrawal limit risk capacity.", "zh": "较短的投资期限与可能提前提款共同降低了风险承担能力。"},
}


def questions():
    return [{"id": key, "weight": weight, "dimension": dimension, "text": {"en": en, "zh": zh},
             "options": [{"en": a, "zh": b} for a, b in zip(en_options, zh_options)]}
            for key, weight, dimension, en, zh, en_options, zh_options in DEFINITIONS]


def assess(answers, years):
    if set(answers) != {row[0] for row in DEFINITIONS} or any(
        type(choice) is not int or not 0 <= choice <= 4 for choice in answers.values()
    ):
        raise FinanceError("Answer all nine risk assessment questions.")
    horizon_choice = sum(years >= threshold for threshold in (1, 3, 5, 10.00001))
    inputs = {**answers, "horizon": min(horizon_choice, answers["horizon"])}
    raw = floor(sum(inputs[key] * 25 * weight for key, weight, *_ in DEFINITIONS) / 100 + .5)
    raw_level = min(5, max(1, (raw + 19) // 20))
    caps = []
    if answers["loss"] == 0 or answers["principal"] == 0:
        caps.append((1, "capital"))
    else:
        if answers["loss"] == 1:
            caps.append((2, "loss5"))
        if answers["loss"] == 2:
            caps.append((3, "loss10"))
    if years < 1 or answers["horizon"] == 0:
        caps.append((2, "year"))
    if (years < 3 or answers["horizon"] <= 1) and answers["withdrawal"] <= 1:
        caps.append((1, "liquidity"))
    level = min([raw_level, *[cap for cap, _ in caps]])

    def dimension_score(dimension):
        rows = [(key, weight) for key, weight, dim, *_ in DEFINITIONS if dim == dimension]
        return round(sum(inputs[key] * weight * 25 for key, weight in rows) /
                     sum(weight for _, weight in rows))

    return {"raw_score": raw, "raw_level": raw_level, "level": level,
            "name": RISK_NAMES[level], "capacity": dimension_score("capacity"),
            "tolerance": dimension_score("tolerance"), "years": years,
            "experience": answers["experience"],
            "loss_tolerance": [0, .05, .10, .20, None][answers["loss"]],
            "reasons": [CAP_REASONS[key] for cap, key in caps if cap < raw_level or key == "capital"],
            "answers": answers}
