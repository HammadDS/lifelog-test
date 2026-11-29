import pytest
from sqlalchemy import delete, select

from app import config, push
from app.db import AuthSession, PushSubscription, Session
from conftest import user_id


@pytest.fixture(autouse=True)
def forget_devices():
    yield
    with Session.begin() as s:  # test_app's push test expects to be the only one with devices
        s.execute(delete(PushSubscription))


def device(api, endpoint: str) -> int:
    sub = {"endpoint": endpoint, "keys": {"p256dh": "k", "auth": "a"}}
    return api.post("/push/subscriptions", json=sub).status_code


def endpoints(api) -> list[str]:
    mine = select(AuthSession.id).where(AuthSession.user_id == user_id(api))
    with Session() as s:
        return sorted(s.scalars(select(PushSubscription.endpoint).where(PushSubscription.session_id.in_(mine))))


def test_push_never_goes_to_an_endpoint_urllib3_reads_as_another_host(api, monkeypatch):
    # urlparse sees fcm.googleapis.com here, but urllib3 ends the host at the backslash and connects to 169.254.169.254
    sneaky = "https://169.254.169.254\\@fcm.googleapis.com/fcm/send/x"
    assert device(api, sneaky) == 422
    assert device(api, "https://attacker.example@fcm.googleapis.com/fcm/send/x") == 422  # no user@ part either
    assert device(api, "https://[::1]]x.fcm.googleapis.com/fcm/send/x") == 422  # a broken host is refused, not a 500
    good = f"https://fcm.googleapis.com/fcm/send/{user_id(api)}/phone"
    assert device(api, good) == 204
    with Session.begin() as s:  # one saved before the check existed
        sid = s.scalar(select(AuthSession.id).where(AuthSession.user_id == user_id(api)))
        s.add(PushSubscription(session_id=sid, endpoint=sneaky, p256dh="k", auth="a"))
    sent = []
    monkeypatch.setattr(push, "webpush", lambda sub, data, **kw: sent.append((sub["endpoint"], kw["requests_session"])))
    monkeypatch.setattr(config, "VAPID_PRIVATE_KEY", "test")

    push.reply(user_id(api), 1, "hi")
    assert [e for e, _ in sent] == [good]  # never sent, and forgotten
    assert endpoints(api) == [good]
    assert sent[0][1].max_redirects == 0  # a push service that redirects can't point the backend anywhere else


def test_push_subscriptions_use_the_default_port_and_a_new_device_replaces_the_least_recent(api):
    assert device(api, "https://fcm.googleapis.com:81/fcm/send/x") == 422
    url = f"https://fcm.googleapis.com/fcm/send/{user_id(api)}/"
    for i in range(push.MAX_DEVICES + 1):
        assert device(api, f"{url}{i}") == 204
    assert endpoints(api) == [f"{url}{i}" for i in range(1, push.MAX_DEVICES + 1)]  # the oldest went
    assert device(api, f"{url}1") == 204  # opening the app saves it again: it is in use
    assert device(api, f"{url}new") == 204
    assert endpoints(api) == sorted([f"{url}1", f"{url}new"] + [f"{url}{i}" for i in range(3, push.MAX_DEVICES + 1)])
