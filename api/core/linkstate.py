"""Link state query utilities."""
import logging
import time
from quantnet_controller.core.abstractdatabase import (
    AsyncAbstractDatabase, DBmodel
)
from quantnet_controller.db.async_broker import (
    init_async_broker_config
)
from quantnet_controller.db.nosql.collection.async_collection import (
    init_async_collection_config
)
from common.config import Config

logger = logging.getLogger(__name__)
_CONFIG = None
AGENT_LIVENESS_TIMEOUT = 20.0


def _collect_stale_nodes(raw_nodes: list, now: float = None) -> set:
    """Return node IDs whose recorded last_seen is expired or cleared."""
    stale = set()
    now_ts = time.time() if now is None else float(now)
    for n in raw_nodes or []:
        if not isinstance(n, dict) or "last_seen" not in n:
            continue
        nid = n.get("systemSettings", {}).get("ID")
        if not nid:
            continue
        ls_val = n.get("last_seen")
        try:
            ls_num = float(ls_val) if ls_val is not None else 0.0
        except (TypeError, ValueError):
            ls_num = 0.0
        if ls_num <= 0 or (now_ts - ls_num) > AGENT_LIVENESS_TIMEOUT:
            stale.add(str(nid))
    return stale


async def get_link_states() -> list:
    """
    Query the LinkState MongoDB collection and return all documents.

    Returns list of dicts with keys: src_cid, dst_cid, channel_id,
    state, timestamp. If collection is empty or unreachable,
    returns empty list. Links incident to stale/down nodes are forced to DOWN.
    """
    global _CONFIG
    try:
        # Initialize async broker config once if not already done
        if _CONFIG is None:
            _CONFIG = Config()
            init_async_broker_config(_CONFIG)
            init_async_collection_config(_CONFIG)

        # Get the link state collection handler
        db = AsyncAbstractDatabase()
        link_db = db.handler(DBmodel.LinkState)

        # Query all documents
        docs = await link_db.find()
        if not docs:
            return []

        try:
            node_db = db.handler(DBmodel.Node)
            raw_nodes = await node_db.find()
            stale_nodes = _collect_stale_nodes(raw_nodes)
        except Exception:
            stale_nodes = set()

        if stale_nodes:
            for doc in docs:
                if isinstance(doc, dict) and (
                    str(doc.get("src_cid", "")) in stale_nodes
                    or str(doc.get("dst_cid", "")) in stale_nodes
                ):
                    doc["state"] = "DOWN"

        return docs
    except Exception as e:
        logger.warning(f"Failed to fetch link states: {e}")
        return []
