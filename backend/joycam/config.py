"""Runtime configuration. Everything secret comes from environment variables."""
import os
import sys
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Settings:
    database_url: str = field(default_factory=lambda: os.getenv("DATABASE_URL", "sqlite:///./joycam.db"))
    admin_token: str = field(default_factory=lambda: os.getenv("JOYCAM_ADMIN_TOKEN", ""))
    llm_enabled: bool = field(default_factory=lambda: bool(os.getenv("ANTHROPIC_API_KEY")))
    model: str = field(default_factory=lambda: os.getenv("JOYCAM_MODEL", "claude-opus-5-6"))
    llm_daily_token_limit: int = field(default_factory=lambda: int(os.getenv("JOYCAM_DAILY_TOKEN_LIMIT", "400000")))
    rate_limit_per_minute: int = field(default_factory=lambda: int(os.getenv("JOYCAM_RATE_LIMIT", "240")))
    github_token: str = field(default_factory=lambda: os.getenv("GITHUB_TOKEN", ""))
    github_repo: str = field(default_factory=lambda: os.getenv("JOYCAM_GITHUB_REPO", ""))
    cors_origins: str = field(default_factory=lambda: os.getenv("JOYCAM_CORS_ORIGINS", ""))
    in_browser: bool = field(default_factory=lambda: sys.platform == "emscripten")


def get_settings() -> Settings:
    return Settings()
