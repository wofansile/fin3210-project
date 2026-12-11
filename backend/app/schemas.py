from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator, model_validator
import re

from .finance.market import ASSETS


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, str_strip_whitespace=True)


class SignIn(Input):
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=128)
    name: str | None = Field(default=None, min_length=1, max_length=50)

    @field_validator("email")
    @classmethod
    def valid_email(cls, email):
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            raise ValueError("Enter a valid email address.")
        return email.lower()


class Preferences(Input):
    language: Literal["en", "zh"]
    theme: Literal["light", "dark"]


class ProfileEdit(Input):
    name: str = Field(min_length=1, max_length=50)


class Investment(Input):
    amount: float = Field(ge=1, le=1e9)
    years: float = Field(ge=1/12, le=40)
    objective: Literal["preserve", "stable", "balanced", "wealth", "growth"]
    preference: Literal["stability", "balance", "upside"] = "balance"
    experience: Literal["new", "learning", "practiced", "invested", "experienced"] = "new"
    target_amount: float | None = Field(default=None, ge=.01, le=1e12)
    target_return: float | None = Field(default=None, gt=-100, le=10000)

    @model_validator(mode="after")
    def one_target(self):
        if self.target_amount is not None and self.target_return is not None:
            raise ValueError("Enter either a target amount or a target cumulative return.")
        return self


class Assessment(Input):
    investment: Investment
    answers: dict[str, StrictInt]


class Adjustment(Input):
    portfolio_id: str
    weights: dict[str, float] = Field(min_length=1, max_length=len(ASSETS))


class GoalChange(Input):
    target_amount: float | None = Field(default=None, ge=.01, le=1e12)
    target_return: float | None = Field(default=None, gt=-100, le=10000)

    @model_validator(mode="after")
    def one_target(self):
        if self.target_amount is not None and self.target_return is not None:
            raise ValueError("Enter either a target amount or a target cumulative return.")
        return self


class Projection(Input):
    portfolio_id: str
    years: float = Field(ge=1/12, le=40)


class SimulationCreate(Input):
    portfolio_id: str | None = None
    source: Literal["historical", "original", "latest", "adjusted"] = "historical"
    amount: float = Field(ge=1, le=1e9)
    start: date
    months: int = Field(ge=1, le=24)


class Advance(Input):
    step: Literal["day", "week", "month"]
    revision: int = Field(ge=0)


class BacktestRequest(Input):
    risk_level: StrictInt | None = Field(default=None, ge=1, le=5)
    start: date | None = None
    end: date | None = None
    train_years: int = Field(default=3, ge=1, le=5)
    rebalance_months: int = Field(default=6, ge=1, le=24)
    cost_bps: float = Field(default=10, ge=0, le=200)


class ChatPrompt(Input):
    text: str = Field(min_length=1, max_length=1800)
    language: Literal["en", "zh"] = "en"
    portfolio_id: str | None = None
    simulation_id: str | None = None


class ChallengeJoin(Input):
    style: Literal["managed", "assisted", "self"]


class Redemption(Input):
    reward: Literal["pro7", "mug", "pro30", "book", "coupon"]
