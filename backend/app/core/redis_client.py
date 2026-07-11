import redis
import logging
from backend.app.core.config import settings

logger = logging.getLogger("redis_client")

# In-Memory Mock Redis implementation for environments without Redis/Docker
class MockRedis:
    def __init__(self):
        self.store = {}
        self.lists = {}
        self.zsets = {}
        logger.info("Initializing in-memory Mock Redis database...")

    def ping(self):
        return True

    def get(self, key):
        return self.store.get(key)

    def set(self, key, value, ex=None):
        self.store[key] = str(value)
        return True

    def setex(self, key, time, value):
        self.store[key] = str(value)
        return True

    def delete(self, key):
        self.store.pop(key, None)
        self.lists.pop(key, None)
        self.zsets.pop(key, None)
        return True

    def decr(self, key):
        val = int(self.store.get(key, 0)) - 1
        self.store[key] = str(val)
        return val

    def incr(self, key):
        val = int(self.store.get(key, 0)) + 1
        self.store[key] = str(val)
        return val

    def lpush(self, key, value):
        if key not in self.lists:
            self.lists[key] = []
        self.lists[key].insert(0, str(value))
        return len(self.lists[key])

    def rpop(self, key):
        if key not in self.lists or not self.lists[key]:
            return None
        return self.lists[key].pop()

    def lrem(self, key, count, value):
        if key in self.lists:
            try:
                self.lists[key].remove(str(value))
            except ValueError:
                pass
        return 1

    def zadd(self, key, mapping):
        if key not in self.zsets:
            self.zsets[key] = {}
        for member, score in mapping.items():
            self.zsets[key][str(member)] = float(score)
        return len(mapping)

    def zrangebyscore(self, key, min_val, max_val):
        if key not in self.zsets:
            return []
        res = []
        for member, score in self.zsets[key].items():
            # Check range
            if min_val == "-inf" or score >= float(min_val):
                if max_val == "+inf" or score <= float(max_val):
                    res.append((member, score))
        res.sort(key=lambda x: x[1])
        return [r[0] for r in res]

    def zrem(self, key, member):
        if key in self.zsets and str(member) in self.zsets[key]:
            del self.zsets[key][str(member)]
            return 1
        return 0

# Mock script callables to mimic Lua executions
class MockClaimScript:
    def __init__(self, mock_redis):
        self.mock_redis = mock_redis

    def __call__(self, keys, args):
        active_key = keys[0]
        paused_key = keys[1]
        concurrency_key = keys[2]
        limit = int(args[0])

        if self.mock_redis.get(paused_key) == "1":
            return None

        current = int(self.mock_redis.get(concurrency_key) or 0)
        if current >= limit:
            return None

        job_id = self.mock_redis.rpop(active_key)
        if job_id:
            self.mock_redis.incr(concurrency_key)
            return job_id
        return None

class MockDispatchScript:
    def __init__(self, mock_redis):
        self.mock_redis = mock_redis

    def __call__(self, keys, args):
        delayed_key = keys[0]
        active_key = keys[1]
        job_id = args[0]

        removed = self.mock_redis.zrem(delayed_key, job_id)
        if removed > 0:
            self.mock_redis.lpush(active_key, job_id)
            return 1
        return 0

# Connection Attempt
try:
    redis_pool = redis.ConnectionPool.from_url(settings.REDIS_URL, decode_responses=True)
    redis_client = redis.Redis(connection_pool=redis_pool)
    # Test connection
    redis_client.ping()
    is_mock = False
    logger.info("Connected to Redis successfully.")
except Exception:
    logger.warning("Redis connection failed. Starting in In-Memory Mock Mode.")
    redis_client = MockRedis()
    is_mock = True

# Lua definitions
CLAIM_JOB_LUA = """
local queue_active_key = KEYS[1]
local queue_paused_key = KEYS[2]
local concurrency_key = KEYS[3]
local concurrency_limit = tonumber(ARGV[1])

local paused = redis.call('GET', queue_paused_key)
if paused == '1' then
    return nil
end

local current_concurrency = tonumber(redis.call('GET', concurrency_key) or "0")
if current_concurrency >= concurrency_limit then
    return nil
end

local job_id = redis.call('RPOP', queue_active_key)
if job_id then
    redis.call('INCR', concurrency_key)
    return job_id
end
return nil
"""

DISPATCH_LUA = """
local delayed_key = KEYS[1]
local active_key = KEYS[2]
local job_id = ARGV[1]

local removed = redis.call('ZREM', delayed_key, job_id)
if removed > 0 then
    redis.call('LPUSH', active_key, job_id)
    return 1
end
return 0
"""

# Configure script wrappers depending on mode
if not is_mock:
    class LazyClaimScript:
        def __init__(self):
            self._script = None
        def __call__(self, *args, **kwargs):
            if self._script is None:
                self._script = redis_client.register_script(CLAIM_JOB_LUA)
            return self._script(*args, **kwargs)

    class LazyDispatchScript:
        def __init__(self):
            self._script = None
        def __call__(self, *args, **kwargs):
            if self._script is None:
                self._script = redis_client.register_script(DISPATCH_LUA)
            return self._script(*args, **kwargs)

    claim_script = LazyClaimScript()
    dispatch_script = LazyDispatchScript()
else:
    claim_script = MockClaimScript(redis_client)
    dispatch_script = MockDispatchScript(redis_client)

def get_redis():
    return redis_client
