"""Keep the latest query turns per user, session and dataset."""

import hashlib
import json
import time
import logging
import re
from typing import Dict, Any, List, Optional

logger = logging.getLogger(__name__)

# Max conversation turns to remember per session
MAX_HISTORY = 6

# Hot-session in-memory cache: { cache_key: [ {query, code, explanation, ts}, … ] }
_cache: Dict[str, list] = {}


def _cache_key(session_id: str, dataset_id: str, user_id: int) -> str:
    scope = json.dumps([user_id, session_id, dataset_id], separators=(",", ":"))
    return hashlib.sha256(scope.encode()).hexdigest()


# --------------------------------------------------------------------------- #
# Public write API                                                             #
# --------------------------------------------------------------------------- #

def add_to_context(
    session_id: str,
    query: str,
    code: str,
    explanation: str,
    user_id: int = 0,
    dataset_id: str = "",
    db=None,          # SQLAlchemy Session — optional for DB persist
) -> None:
    """Record a successful turn for the supplied conversation."""
    entry = {
        "query":       query,
        "code":        code,
        "explanation": explanation,
        "dataset_id":  dataset_id,
        "timestamp":   time.time(),
    }

    key = _cache_key(session_id, dataset_id, user_id)

    # ── Memory cache ─────────────────────────────────────
    if db is None:
        _cache[key] = (_cache.get(key, []) + [entry])[-MAX_HISTORY:]
        return

    # ── DB persist (best-effort) ──────────────────────────
    if db is not None and user_id:
        try:
            from database.models import ConversationContext
            # Count existing turns
            existing = (
                db.query(ConversationContext)
                .filter(ConversationContext.session_id == key, ConversationContext.user_id == user_id)
                .count()
            )
            row = ConversationContext(
                session_id  = key,
                user_id     = user_id,
                turn_index  = existing,
                query       = query,
                code        = code,
                explanation = explanation,
            )
            db.add(row)
            db.commit()

            # Trim old turns — keep only last MAX_HISTORY
            all_turns = (
                db.query(ConversationContext)
                .filter(ConversationContext.session_id == key, ConversationContext.user_id == user_id)
                .order_by(ConversationContext.id.asc())
                .all()
            )
            if len(all_turns) > MAX_HISTORY:
                for old in all_turns[: len(all_turns) - MAX_HISTORY]:
                    db.delete(old)
                db.commit()

        except Exception as exc:
            db.rollback()
            logger.warning("Failed to persist conversation context: %s", exc)


# --------------------------------------------------------------------------- #
# Public read API                                                              #
# --------------------------------------------------------------------------- #

def get_context(session_id: str, dataset_id: str = "", db=None, user_id: int = 0) -> List[Dict[str, Any]]:
    """
    Return conversation history for a session.
    Database-backed requests read committed turns; offline calls use memory.
    """
    key = _cache_key(session_id, dataset_id, user_id)

    if db is None:
        return _cache.get(key, [])

    # Cache miss — try DB
    if db is not None:
        try:
            from database.models import ConversationContext
            rows = (
                db.query(ConversationContext)
                .filter(ConversationContext.session_id == key, ConversationContext.user_id == user_id)
                .order_by(ConversationContext.id.desc())
                .limit(MAX_HISTORY)
                .all()
            )
            if rows:
                history = [
                    {
                        "query":       r.query,
                        "code":        r.code,
                        "explanation": r.explanation,
                        "dataset_id":  dataset_id,
                        "timestamp":   r.created_at.timestamp() if r.created_at else 0,
                    }
                    for r in reversed(rows)
                ]
                return history
        except Exception as exc:
            logger.warning("Failed to load conversation context from DB: %s", exc)

    return []


def needs_previous_result(question: str, columns: list[str]) -> bool:
    """Pass prior plans only for references or incomplete refinements.

    A complete request for a measure starts fresh, even when a preceding
    question used exactly the same measures with a narrower population.
    """
    q = " ".join(question.casefold().split())
    if re.search(r"\b(start over|new question|ignore (?:all |the )?(?:previous|prior)|without (?:any )?filters|unfiltered|entire dataset|all products)\b", q):
        return False
    if re.search(r"\b(same|previous|above|those|these|them|that|instead|again|its|it|those results|as before|keep the filters|what about|how about|उनका|वही|उसी|इन्हें|wahi|uska)\b", q):
        return True
    if re.match(r"^(?:now |and )?(?:only |just |for |by |filter |exclude |except |break down |split by |sort |group by |limit |restrict |अब |sirf )", q):
        return True
    if re.search(r"\b(?:row count|how many (?:rows|records)|count (?:all )?(?:rows|records)|total (?:rows|records))\b", q):
        return False
    names = [name.casefold() for name in columns if name.strip()]
    named = any(re.search(r"(?<!\w)"+re.escape(name)+r"(?!\w)", q) for name in names)
    statistic = re.search(r"\b(?:total|sum|median|average|mean|minimum|maximum|count|percent(?:age)?|share|correlation|distribution|histogram|outliers?|box ?plot|heat ?map|scatter|कुल|औसत)\b", q)
    if named and statistic:
        return False
    return bool(re.match(r"^(?:now|and|then|also|compare with|use|make|show only|last|this)\b", q)
                or re.search(r"\b(?:only|per month|by week|by month|by year)\??$", q)
                or (not named and len(q.split()) <= 6))


def build_context_string(session_id: str, dataset_id: str = "", db=None, user_id: int = 0) -> Optional[str]:
    """
    Build a formatted context string for the LLM prompt.
    Returns None if no history exists.
    """
    history = get_context(session_id, dataset_id=dataset_id, db=db, user_id=user_id)
    if not history:
        return None

    lines = ["PREVIOUS CONVERSATION:"]
    for i, entry in enumerate(history, 1):
        lines.append(f"  Turn {i}:")
        lines.append(f"    User asked: {entry['query']}")
        lines.append(f"    Generated code: {entry['code']}")
    lines.append("")
    lines.append("Use the above context to understand follow-up questions.")
    lines.append("If the user says 'now only for X' or 'filter by Y', modify the PREVIOUS code accordingly.")

    return "\n".join(lines)


def clear_context(session_id: str, dataset_id: str = "", db=None, user_id: int = 0) -> None:
    """Clear conversation history for a session (memory + DB)."""
    key = _cache_key(session_id, dataset_id, user_id)
    _cache.pop(key, None)

    if db is not None:
        try:
            from database.models import ConversationContext
            db.query(ConversationContext).filter(
                ConversationContext.session_id == key, ConversationContext.user_id == user_id
            ).delete()
            db.commit()
        except Exception as exc:
            logger.warning("Failed to clear conversation context from DB: %s", exc)
