"""Cache validated plans, never frames or computed answers. Always recompute on current data."""
import hashlib
import json
import os
from datetime import date
from functools import lru_cache
from services.analysis_plan import AnalysisPlan


@lru_cache(maxsize=1)
def client():
    import redis
    return redis.from_url(os.environ["REDIS_URL"], socket_timeout=1, socket_connect_timeout=1)


def cached_plan(generate, llm, model, question, metadata, context, owner, version):
    if not os.getenv("REDIS_URL"):
        return generate(llm, model, question, metadata, context)
    scope = [str(date.today()), owner, version, model, metadata, question, context]
    key = "analysis:v1:" + hashlib.sha256(json.dumps(scope).encode()).hexdigest()
    try:
        data = client().get(key)
        if data:
            cached = json.loads(data)
            return AnalysisPlan.model_validate(cached["plan"]), cached["model"]
    except Exception:
        pass
    plan, used = generate(llm, model, question, metadata, context)
    try:
        client().setex(key, 600, json.dumps(dict(plan=plan.model_dump(), model=used)))
    except Exception:
        pass
    return plan, used
