import asyncio
import base64
import io
import json
import os
import sys
import threading
import wave
from datetime import date, timedelta
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import anthropic
import httpx2
import pytest
from PIL import Image
from sqlalchemy import delete, select

from app import config, llm, main, notify, push, recall, voice
from app.db import (Conversation, Engagement, Interest, Lock, Notification, PushSubscription, Recollection, Session,
                    User, now)
from app.security import read_access_token
from conftest import PASSWORD, say, statement, stranger, user_id


def test_rejects_missing_and_bad_tokens(client):
    assert client.post("/conversations", json={"text": "hi"}).status_code == 401
    assert client.get("/conversations", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_chat_stores_both_sides(api):
    r = say(api, "Played table tennis today")
    assert r.status_code == 201 and r.json()["reply"] == "Nice. How did it go?"
    detail = api.get(f"/conversations/{api.convo}").json()
    assert [(m["role"], m["text"]) for m in detail["transcript"]] == [
        ("user", "Played table tennis today"),
        ("assistant", "Nice. How did it go?"),
    ]


def test_rejects_empty_and_huge_messages(api):
    assert say(api, "").status_code == 422
    assert say(api, "x" * 4001).status_code == 422


def test_extracted_interests_reach_the_next_reply(api, fake_llm):
    fake_llm["extract"].append([{"name": "Table Tennis ", "facts": [{"key": "weak shot", "value": "backhand"}]}])
    say(api, "My backhand is still weak")
    say(api, "Anyway")
    assert "- table tennis (weak shot: backhand)" in fake_llm["profiles"][-1]


def test_dropped_interest_stays_dropped(api, fake_llm):
    fake_llm["extract"].append([{"name": "guitar", "facts": []}])
    say(api, "Tried guitar once")
    with Session.begin() as s:
        s.scalar(select(Interest).where(Interest.name == "guitar", Interest.user_id == user_id(api))).status = "dropped"

    fake_llm["extract"].append([{"name": "guitar", "facts": [{"key": "brand", "value": "yamaha"}]}])
    say(api, "Saw a guitar in a shop")
    say(api, "Anyway")
    with Session() as s:
        guitar = s.scalar(select(Interest).where(Interest.name == "guitar", Interest.user_id == user_id(api)))
        assert guitar.status == "dropped" and guitar.facts == []
    assert "guitar" not in fake_llm["profiles"][-1]


def test_separate_chats_keep_separate_context(api, fake_llm):
    say(api, "Morning")
    first = api.convo
    say(api, "Something else entirely", new=True)
    assert api.convo != first
    assert [m["text"] for m in fake_llm["sent"][-1]] == ["Something else entirely"]  # no bleed from the first chat
    chats = api.get("/conversations").json()
    assert [c["id"] for c in chats] == [api.convo, first]  # most recently active first


def test_new_chat_gets_a_title_once(api, fake_llm):
    fake_llm["extract"].append({"title": "Morning run thoughts"})
    say(api, "Went for a run")
    fake_llm["extract"].append({"title": "Something else"})
    say(api, "And then breakfast")
    assert api.get(f"/conversations/{api.convo}").json()["title"] == "Morning run thoughts"


def test_rename_and_delete_chat(api):
    say(api, "hello")
    assert api.patch(f"/conversations/{api.convo}", json={"title": " Hello chat "}).json()["title"] == "Hello chat"
    assert api.delete(f"/conversations/{api.convo}").status_code == 204
    assert api.get(f"/conversations/{api.convo}").status_code == 404
    assert api.post(f"/conversations/{api.convo}/messages", json={"text": "hi"}).status_code == 404


def test_chats_are_paginated_without_gaps(api):
    for i in range(5):
        say(api, f"chat {i}", new=True)
    page1 = api.get("/conversations?limit=2").json()
    page2 = api.get("/conversations?limit=2&offset=2").json()
    page3 = api.get("/conversations?limit=2&offset=4").json()
    ids = [c["id"] for c in page1 + page2 + page3]
    assert len(ids) == len(set(ids)) == 5


def test_engagement_counts_reply_words(api):
    say(api, "Match on Saturday")
    say(api, "Lost but played well")
    with Session() as s:
        e = s.get(Engagement, api.convo)
        assert e.replied and e.reply_length == 4


def test_daily_limit(api, monkeypatch):
    monkeypatch.setattr(main, "DAILY_LIMIT", 2)
    assert say(api, "1").status_code == 201
    assert say(api, "2").status_code == 200
    assert say(api, "3").status_code == 429


def test_delete_account_needs_password_and_removes_everything(api, fake_llm):
    fake_llm["extract"].append([{"name": "running", "facts": [{"key": "distance", "value": "5k"}]}])
    say(api, "Ran 5k")
    uid = user_id(api)
    assert api.request("DELETE", "/users/me", json={"password": "wrong password"}).status_code == 403
    assert api.request("DELETE", "/users/me", json={"password": PASSWORD}).status_code == 204
    assert api.get("/conversations").status_code == 401  # the session went with the account
    with Session() as s:
        assert s.get(User, uid) is None
        assert s.scalars(select(Interest).where(Interest.user_id == uid)).all() == []


def test_model_sees_only_recent_history(api, fake_llm, monkeypatch):
    monkeypatch.setattr(main, "HISTORY", 3)
    for text in ["one", "two", "three"]:
        say(api, text)
    sent = fake_llm["sent"][-1]
    assert [m["text"] for m in sent] == ["two", "Nice. How did it go?", "three"]  # trimmed to open with the user


def test_failed_reply_saves_nothing(api, fake_llm):
    fake_llm["fail"] = True
    assert say(api, "Hello?").status_code == 502
    assert api.get("/conversations").json() == []


# --- recall from old chats ---


def recollections(**where) -> list[tuple]:
    with Session() as s:
        rows = s.scalars(select(Recollection).filter_by(**where).order_by(Recollection.conversation_id,
                                                                          Recollection.message_index))
        return [(r.conversation_id, r.message_index, r.text) for r in rows]


def test_each_user_message_is_embedded(api):
    say(api, "Ran 5k this morning")
    say(api, "Legs are sore now")
    assert recollections(user_id=user_id(api)) == [(api.convo, 0, "Ran 5k this morning"),
                                                   (api.convo, 2, "Legs are sore now")]


def test_an_old_chat_comes_back_but_not_the_messages_already_sent(api, fake_llm, monkeypatch):
    fake_llm["extract"].append({"title": "Leg day"})
    say(api, "my shoulder hurts after deadlifts", new=True)
    say(api, "my shoulder hurts after deadlifts today", new=True)
    say(api, "my shoulder hurts after deadlifts today")  # the first one in this chat is in the 20 being sent
    assert [(r["day"], r["title"], r["text"]) for r in fake_llm["recalled"][-1]] == [
        (f"{now():%A %d %B %Y}", "Leg day", "my shoulder hurts after deadlifts")]
    monkeypatch.setattr(main, "HISTORY", 2)  # now the earlier ones in this chat fall outside what is sent
    say(api, "my shoulder hurts after deadlifts today")
    assert [r["text"] for r in fake_llm["recalled"][-1]] == ["my shoulder hurts after deadlifts today"] * 2 + [
        "my shoulder hurts after deadlifts"]


def test_unrelated_messages_are_not_recalled(api, fake_llm):
    say(api, "baking sourdough bread with my sister", new=True)
    say(api, "my shoulder hurts after deadlifts", new=True)
    assert fake_llm["recalled"][-1] == []


def test_recall_never_crosses_users(api, fake_llm):
    say(api, "my shoulder hurts after deadlifts")
    other = stranger(api)
    said = "my shoulder hurts after deadlifts"
    assert recall.search(read_access_token(other["Authorization"][7:])[0], said, None, 0, "UTC") == []
    assert [r["text"] for r in recall.search(user_id(api), said, None, 0, "UTC")] == [said]  # it is there, just not theirs
    assert api.post("/conversations", json={"text": "my shoulder hurts after deadlifts"}, headers=other).status_code == 201
    assert fake_llm["recalled"][-1] == []


def test_deleting_a_chat_or_the_account_removes_its_recollections(api):
    say(api, "first chat", new=True)
    first = api.convo
    say(api, "second chat", new=True)
    assert api.delete(f"/conversations/{first}").status_code == 204
    assert recollections(user_id=user_id(api)) == [(api.convo, 0, "second chat")]
    uid = user_id(api)
    assert api.request("DELETE", "/users/me", json={"password": PASSWORD}).status_code == 204
    assert recollections(user_id=uid) == []


def test_chat_replies_without_recall_when_the_embedder_fails(api, fake_llm, fake_embed):
    fake_embed["fail"] = True
    fake_llm["extract"].append({"title": "Still titled"})
    r = say(api, "Hello?")
    assert r.status_code == 201 and r.json()["reply"] == "Nice. How did it go?"
    assert fake_llm["recalled"][-1] == []
    assert recollections(user_id=user_id(api)) == []
    assert api.get(f"/conversations/{api.convo}").json()["title"] == "Still titled"  # learn() still ran


def test_backfill_embeds_older_chats_once(api):
    with Session.begin() as s:
        c = Conversation(user_id=user_id(api), started_by="user", transcript=[
            {"role": "user", "text": "Ran 5k", "at": now().isoformat()},
            {"role": "assistant", "text": "Nice", "at": now().isoformat()},
            {"role": "user", "text": "Legs hurt", "at": now().isoformat()},
        ])
        s.add(c)
    recall.backfill()
    assert recall.backfill() == 0
    assert recollections(conversation_id=c.id) == [(c.id, 0, "Ran 5k"), (c.id, 2, "Legs hurt")]


# --- settings ---


def test_me_settings_and_stats(api, fake_llm):
    fake_llm["extract"].append([{"name": "running", "facts": []}])
    say(api, "Ran 5k this morning")
    me = api.get("/me").json()
    assert me["name"] is None and me["timezone"] == "UTC" and me["checkins_enabled"] is True
    assert me["stats"] == {"conversations": 1, "messages": 2, "interests": 1}

    me = api.patch("/me", json={"name": "  Sam ", "timezone": "Asia/Karachi", "checkins_enabled": False}).json()
    assert (me["name"], me["timezone"], me["checkins_enabled"]) == ("Sam", "Asia/Karachi", False)
    assert api.patch("/me", json={"timezone": "Mars/Olympus"}).status_code == 422
    assert api.patch("/me", json={"name": ""}).json()["name"] is None


def test_profile_prompt_uses_name_and_local_time(api, fake_llm):
    api.patch("/me", json={"name": "Sam", "timezone": "Asia/Karachi"})
    say(api, "hi")
    assert "Their name is Sam." in fake_llm["profiles"][-1]
    assert "where they are" in fake_llm["profiles"][-1]


def test_gender_and_colour_palette(api):
    me = api.get("/me").json()
    assert (me["gender"], me["palette"]) == (None, "ember")  # Lifelog's own colours until they pick
    me = api.patch("/me", json={"gender": "woman", "palette": "rose"}).json()
    assert (me["gender"], me["palette"]) == ("woman", "rose")
    me = api.patch("/me", json={"gender": ""}).json()  # not saying is a choice too
    assert (me["gender"], me["palette"]) == (None, "rose")  # a partial update leaves the rest alone


@pytest.mark.parametrize("body", [{"palette": "pink"}, {"palette": ""}, {"gender": "other"}],
                         ids=["unknown-palette", "empty-palette", "unknown-gender"])
def test_unknown_gender_or_palette_is_refused(api, body):
    assert api.patch("/me", json=body).status_code == 422


def test_export_has_everything(api, fake_llm):
    fake_llm["extract"].append([{"name": "chess", "facts": [{"key": "opening", "value": "sicilian"}]}])
    say(api, "Chess night with friends")
    data = api.get("/me/export").json()
    assert data["memory"][0]["facts"][0]["value"] == "sicilian"
    assert data["conversations"][0]["transcript"][0]["text"] == "Chess night with friends"
    assert data["account"]["stats"]["messages"] == 2


def test_export_is_streamed_in_the_same_format(api, fake_llm):
    say(api, "Photos from the hike")
    ids = [api.post(f"/days/{today().isoformat()}/photos", content=jpeg(40 + i, 30)).json()["id"] for i in range(3)]
    r = api.get("/me/export")
    assert "content-length" not in r.headers  # written as it goes, not built whole in memory first
    data = r.json()
    assert list(data) == ["account", "memory", "conversations", "journal", "reflections", "photos"]
    assert [base64.b64decode(p["data_url"].split(",", 1)[1]) for p in data["photos"]] == [
        api.get(f"/photos/{i}").content for i in ids]
    assert data["conversations"][0]["transcript"][0]["text"] == "Photos from the hike"


# --- memory ---


def test_edit_and_forget_memory(api, fake_llm):
    fake_llm["extract"].append([{"name": "guitar", "facts": [{"key": "brand", "value": "yamaha"},
                                                             {"key": "level", "value": "beginner"}]}])
    say(api, "Guitar practice after work")
    [guitar] = api.get("/profile").json()
    brand, level = guitar["facts"]
    assert brand["quote"] == "Guitar practice after work"

    assert api.patch(f"/facts/{brand['id']}", json={"value": " fender "}).json()["value"] == "fender"
    assert api.get("/profile").json()[0]["facts"][0]["quote"] is None  # their correction, not their words any more
    assert api.delete(f"/facts/{level['id']}").status_code == 204
    assert api.patch(f"/interests/{guitar['id']}", json={"status": "dropped"}).status_code == 200
    [guitar] = api.get("/profile").json()
    assert guitar["status"] == "dropped" and [f["value"] for f in guitar["facts"]] == ["fender"]

    assert api.patch(f"/interests/{guitar['id']}", json={"status": "fading"}).status_code == 422
    assert api.delete(f"/interests/{guitar['id']}").status_code == 204
    assert api.get("/profile").json() == []


def test_cannot_touch_someone_elses_memory(api, fake_llm):
    fake_llm["extract"].append([{"name": "chess", "facts": [{"key": "opening", "value": "sicilian"}]}])
    say(api, "Played chess today")
    [chess] = api.get("/profile").json()
    convo_id = api.get("/conversations").json()[0]["id"]

    stranger_headers = stranger(api)
    assert api.patch(f"/facts/{chess['facts'][0]['id']}", json={"value": "x"}, headers=stranger_headers).status_code == 404
    assert api.delete(f"/interests/{chess['id']}", headers=stranger_headers).status_code == 404
    assert api.get(f"/conversations/{convo_id}", headers=stranger_headers).status_code == 404


# --- memory standard (docs/memory-standard.md) ---

EXAMPLE = ("Finally hit 175 on deadlift today. Bilal says I'll be on Olympia next year lol. "
           "Hira's mid-terms start Monday. Honestly thinking of quitting my job haha. Was Nietzsche right?")


def test_only_serious_lasting_statements_are_kept(api, fake_llm):
    fake_llm["extract"].append({"statements": [
        statement("Finally hit 175 on deadlift today", topic="gym", key="deadlift", value="175kg PR"),
        statement("Bilal says I'll be on Olympia next year lol", category="joke", serious="no", topic="gym",
                  key="goal", value="Olympia"),
        statement("Honestly thinking of quitting my job haha", category="goal", serious="unclear", topic="work",
                  key="plan", value="quit"),
        statement("Was Nietzsche right?", category="question", topic="philosophy"),
    ]})
    say(api, EXAMPLE)
    [gym] = api.get("/profile").json()  # no work, no philosophy: a joke, a maybe and a question start nothing
    assert gym["name"] == "gym" and [(f["key"], f["value"], f["quote"]) for f in gym["facts"]] == [
        ("deadlift", "175kg PR", "Finally hit 175 on deadlift today")]


def test_a_memory_needs_the_users_own_words(api, fake_llm):
    fake_llm["extract"].append({"statements": [
        statement("I train five days a week", topic="gym", key="schedule", value="5 days"),  # not in the message
        statement("Nice. How did it go?", topic="gym", key="mood", value="good"),  # Lifelog's words, not theirs
        statement("Bilal", topic="gym", key="spotter", value="Bilal"),  # theirs, but a lone name shows nothing
    ]})
    say(api, EXAMPLE)
    assert api.get("/profile").json() == []


def test_other_people_get_their_own_place(api, fake_llm):
    fake_llm["extract"].append({"statements": [
        statement("Hira's mid-terms start Monday", about="Hira", topic="Hira", key="exams", value="mid-terms Monday"),
    ]})
    say(api, EXAMPLE)
    [hira] = api.get("/profile").json()
    assert (hira["name"], hira["kind"], hira["facts"][0]["key"]) == ("Hira", "person", "exams")

    fake_llm["extract"].append({"statements": [
        statement("hira's mid-terms went fine", about="hira", topic="hira", key="exams", value="went fine")]})
    say(api, "Hira's mid-terms went fine")
    [hira] = api.get("/profile").json()  # the same Hira, whatever the case
    assert [f["value"] for f in hira["facts"]] == ["went fine"]
    say(api, "Anyway")
    assert "People in their life:\n- Hira (exams: went fine)" in fake_llm["profiles"][-1]


def test_a_new_value_keeps_the_old_one_as_history(api, fake_llm):
    fake_llm["extract"].append({"statements": [statement("Deadlift 170 today", topic="gym", key="deadlift", value="170kg")]})
    say(api, "Deadlift 170 today")
    fake_llm["extract"].append({"statements": [
        statement("Finally hit 175 on deadlift", topic="gym", key="Deadlift", value="175kg"),
        statement("want 180 by December", category="goal", topic="gym", key="goal", value="180kg by December"),
        statement("180 with a dodgy shoulder is rash", category="belief", topic="gym", key="deadlift", value="rash"),
    ]})
    say(api, "Finally hit 175 on deadlift, want 180 by December. 180 with a dodgy shoulder is rash")
    [gym] = api.get("/profile").json()  # a belief under the same key never ends the fact
    assert [(f["key"], f["value"], f["category"]) for f in gym["facts"]] == [
        ("deadlift", "175kg", "fact"), ("goal", "180kg by December", "goal"), ("deadlift", "rash", "belief")]
    assert [(h["value"], h["quote"]) for h in gym["history"]] == [("170kg", "Deadlift 170 today")]
    assert gym["history"][0]["valid_to"] is not None
    say(api, "Anyway")
    assert "goal: 180kg by December (goal)" in fake_llm["profiles"][-1]  # a wish isn't taken for a done deal


def test_questions_and_moods_count_a_day_for_a_known_topic(api, fake_llm):
    fake_llm["extract"].append([{"name": "philosophy", "facts": []}])
    say(api, "Reading Kant again tonight")
    fake_llm["extract"].append({"statements": [
        statement("Was Nietzsche right?", category="question", topic="philosophy"),
        statement("so tired today", category="temporary", topic="sleep", key="tired", value="yes"),
    ]})
    say(api, "Was Nietzsche right? so tired today")
    [philosophy] = api.get("/profile").json()  # no "sleep" topic from a passing mood
    assert len(philosophy["days"]) == 1 and philosophy["strength"] == "mentioned"  # one day, however many messages


def test_strength_is_counted_from_days():
    from app.main import _strength
    d = date(2026, 10, 1)
    assert _strength([d, d + timedelta(days=1)]) == "mentioned"
    assert _strength([d, d + timedelta(days=3), d + timedelta(days=6)]) == "recurring"
    assert _strength([d, d + timedelta(days=7), d + timedelta(days=14)]) == "established"


def test_people_get_no_decay_checks(api, fake_llm):
    fake_llm["extract"].append({"statements": [
        statement("Hira's mid-terms start Monday", about="Hira", key="exams", value="mid-terms")]})
    say(api, EXAMPLE)
    with Session.begin() as s:  # not mentioned for two months: an interest would get "How's ... going?"
        s.scalar(select(Interest).where(Interest.user_id == user_id(api))).last_confirmed = now() - timedelta(days=60)
    assert api.get("/notifications").json() == []


# --- timeline ---


def test_conversation_list_and_detail(api):
    say(api, "First thing")
    say(api, "Second thing")
    [summary] = api.get("/conversations").json()
    assert summary["messages"] == 4 and summary["preview"] == "Nice. How did it go?" and summary["started_by"] == "user"
    detail = api.get(f"/conversations/{summary['id']}").json()
    assert [m["text"] for m in detail["transcript"]][::2] == ["First thing", "Second thing"]


# --- notifications (the trigger engine) ---


def deliver_now(api):
    """Skip the wait: make every scheduled notification due."""
    with Session.begin() as s:
        for n in s.scalars(select(Notification).where(Notification.user_id == user_id(api))):
            n.deliver_at = now() - timedelta(minutes=1)


def test_follow_up_waits_then_opens_a_chat_lifelog_starts(api, fake_llm):
    fake_llm["extract"].append({"open_thread": "How did the match against Bilal go?",
                                "open_thread_reason": "You mentioned a match on Saturday."})
    say(api, "Match against Bilal on Saturday")
    assert api.get("/notifications").json() == []  # waits until the chat has gone quiet
    deliver_now(api)

    [n] = api.get("/notifications").json()
    assert (n["kind"], n["question"], n["reason"]) == (
        "follow_up", "How did the match against Bilal go?", "You mentioned a match on Saturday.")
    assert api.get("/notifications/unread").json() == {"count": 1}
    assert api.post("/notifications/read").status_code == 204
    assert api.get("/notifications/unread").json() == {"count": 0}

    opened = api.post(f"/notifications/{n['id']}/answer").json()
    assert api.post(f"/notifications/{n['id']}/answer").json() == opened  # answering twice: same chat
    api.convo = opened["conversation_id"]
    say(api, "Won 3-2!")
    assert fake_llm["sent"][-1][0] == {"role": "user", "text": "[opens the app]"}
    assert [m["text"] for m in fake_llm["sent"][-1][1:]] == ["How did the match against Bilal go?", "Won 3-2!"]
    chat = api.get(f"/conversations/{api.convo}").json()
    assert chat["started_by"] == "bot" and chat["trigger_reason"] == "follow_up" and chat["messages"] == 3


def test_one_follow_up_at_a_time(api, fake_llm):
    fake_llm["extract"].append({"open_thread": "First question?"})
    say(api, "one")
    fake_llm["extract"].append({"open_thread": "Second question?"})
    say(api, "two")
    deliver_now(api)
    assert [n["question"] for n in api.get("/notifications").json()] == ["Second question?"]


def test_decay_check_still_or_stopped(api, fake_llm):
    fake_llm["extract"].append([{"name": "swimming", "facts": []}, {"name": "chess", "facts": []}])
    say(api, "Swam and played chess")
    with Session.begin() as s:  # neither mentioned for three weeks
        for i in s.scalars(select(Interest).where(Interest.user_id == user_id(api))):
            i.last_confirmed = now() - timedelta(days=21 + i.id % 2)
    first = api.get("/notifications").json()
    assert len(first) == 1 and first[0]["kind"] == "decay_check"  # one check at a time
    assert first[0]["question"].startswith("How's ") and "in 2" in first[0]["reason"]
    assert api.post(f"/notifications/{first[0]['id']}/stopped").status_code == 204
    assert [n for n in api.get("/notifications").json() if n["status"] == "pending"] == []  # one question a day
    with Session.begin() as s:  # the next day
        s.get(Notification, first[0]["id"]).created_at = now() - timedelta(days=1)

    second = [n for n in api.get("/notifications").json() if n["status"] == "pending"]
    assert len(second) == 1 and second[0]["interest"] != first[0]["interest"]
    assert api.post(f"/notifications/{second[0]['id']}/still").status_code == 204
    statuses = {i["name"]: i["status"] for i in api.get("/profile").json()}
    assert statuses == {first[0]["interest"]: "dropped", second[0]["interest"]: "active"}
    assert api.post(f"/notifications/{second[0]['id']}/still").status_code == 409  # already answered


def test_one_question_a_day_and_quiet_hello(api, fake_llm):
    with Session.begin() as s:  # a new account that has been silent for four days
        s.get(User, user_id(api)).created_at = now() - timedelta(days=4)
    [hello] = api.get("/notifications").json()
    assert hello["kind"] == "quiet" and "4 days" in hello["reason"]
    assert len(api.get("/notifications").json()) == 1  # running the triggers again adds nothing

    for q in ("A?", "B?", "C?"):
        fake_llm["extract"].append({"open_thread": q})
        say(api, q)
    deliver_now(api)
    assert [n["kind"] for n in api.get("/notifications").json()] == ["quiet"]  # today's question is asked


def test_evening_check_in_only_when_nothing_written_today(api, fake_llm, monkeypatch):
    def evening(user):  # this week's Wednesday, so a Saturday look back can't join in
        local = now().astimezone(ZoneInfo(user.timezone))
        return (local + timedelta(days=2 - local.weekday())).replace(hour=20)
    monkeypatch.setattr(notify, "_clock", evening)
    [check_in] = api.get("/notifications").json()
    assert (check_in["kind"], check_in["question"]) == ("check_in", "How was today?")
    assert len(api.get("/notifications").json()) == 1

    other = stranger(api)
    say(api, "Long day but a good one")  # someone who has written today gets no check-in
    assert api.get("/notifications", headers=other).json()[0]["kind"] == "check_in"
    with Session.begin() as s:
        s.execute(delete(Notification))
    assert api.get("/notifications").json() == []


def test_saturday_brings_a_look_back_at_the_week(api, fake_llm, monkeypatch):
    def saturday(user):
        local = now().astimezone(ZoneInfo(user.timezone))
        # this week's, so today's chat is in it; noon, before the evening check-in can show
        return (local + timedelta(days=5 - local.weekday())).replace(hour=12)
    monkeypatch.setattr(notify, "_clock", saturday)
    assert api.get("/notifications").json() == []  # nothing written this week: nothing to look back on

    say(api, "Gym and then a long chat with Hira")
    [weekly] = [n for n in api.get("/notifications").json() if n["kind"] == "weekly"]
    assert weekly["question"] == "Your week, looked back" and weekly["reason"].startswith("It's Saturday.")
    assert api.post(f"/notifications/{weekly['id']}/answer").json() == {"conversation_id": None}  # it opens Home
    assert api.post(f"/notifications/{weekly['id']}/answer").json() == {"conversation_id": None}
    assert len([n for n in api.get("/notifications").json() if n["kind"] == "weekly"]) == 1  # once a Saturday


def test_no_questions_when_check_ins_are_off(api, fake_llm):
    api.patch("/me", json={"checkins_enabled": False})
    fake_llm["extract"].append({"open_thread": "Anything?"})
    say(api, "hello")
    deliver_now(api)
    assert api.get("/notifications").json() == []


def test_cannot_answer_someone_elses_notification(api, fake_llm):
    fake_llm["extract"].append({"open_thread": "Mine?"})
    say(api, "hello")
    deliver_now(api)
    [n] = api.get("/notifications").json()
    assert api.post(f"/notifications/{n['id']}/answer", headers=stranger(api)).status_code == 404


# --- push notifications ---


def test_push_sends_each_new_question_once_and_chat_replies_to_signed_in_devices(api, monkeypatch):
    def evening(user):
        local = now().astimezone(ZoneInfo(user.timezone))
        return (local + timedelta(days=2 - local.weekday())).replace(hour=20)
    monkeypatch.setattr(notify, "_clock", evening)
    sent = []

    def webpush(sub, data, **_):
        sent.append((sub["endpoint"].rsplit("/", 1)[1], json.loads(data)))
        if sub["endpoint"].endswith("/gone"):
            raise push.WebPushException("Push failed: 410", response=SimpleNamespace(status_code=410))
    monkeypatch.setattr(push, "webpush", webpush)
    monkeypatch.setattr(config, "VAPID_PRIVATE_KEY", "test")

    def device(name: str, headers: dict | None = None) -> int:
        endpoint = f"https://fcm.googleapis.com/fcm/send/{user_id(api)}/{name}"
        sub = {"endpoint": endpoint, "keys": {"p256dh": "k", "auth": "a"}}
        return api.post("/push/subscriptions", json=sub, headers=headers or {}).status_code

    def session() -> dict:
        tokens = api.post("/auth/login", json={"email": api.tokens["email"], "password": PASSWORD}).json()
        return tokens | {"headers": {"Authorization": f"Bearer {tokens['access_token']}"}}

    bad = {"endpoint": "https://169.254.169.254/latest", "keys": {"p256dh": "k", "auth": "a"}}
    assert api.post("/push/subscriptions", json=bad).status_code == 422  # only the browsers' push services
    assert device("phone") == device("phone") == 204
    assert device("gone", session()["headers"]) == 204
    signed_out = session()
    assert device("laptop", signed_out["headers"]) == 204
    assert api.post("/auth/logout", json={"refresh_token": signed_out["refresh_token"]}).status_code == 204

    push.deliver()  # the evening check-in is made and pushed without anyone opening the app
    [n] = api.get("/notifications").json()
    message = {"title": "How was today?", "body": n["reason"], "url": "/notifications", "tag": f"n{n['id']}"}
    assert sorted(sent) == [("gone", message), ("phone", message)]  # not the device that signed out
    push.deliver()
    assert len(sent) == 2  # once each
    with Session() as s:  # the browser that went away is forgotten; the signed-out one waits for its next sign-in
        assert sorted(e.rsplit("/", 1)[1] for e in s.scalars(select(PushSubscription.endpoint).where(
            PushSubscription.endpoint.contains(f"/{user_id(api)}/")))) == ["laptop", "phone"]

    say(api, "Back from the gym")  # Lifelog's reply in a chat comes as a notification too
    chat = api.convo
    assert sent[2:] == [("phone", {"title": "Lifelog", "body": "Nice. How did it go?", "url": f"/chat/{chat}",
                                   "tag": f"chat{chat}"})]

    question = SimpleNamespace(id=1, question="How's swimming going?", reason="You haven't mentioned it in 15 days.")
    assert push._message(question, locked=True)["body"] == "Lifelog has a question for you."  # nothing from the journal


# --- journal ---


def today() -> date:
    return now().date()  # test users stay on UTC


def test_day_mood_activities_and_prompts(api, fake_llm):
    fake_llm["extract"].append([{"name": "table tennis", "facts": []}])
    say(api, "Table tennis tonight")
    d = today().isoformat()
    r = api.patch(f"/days/{d}", json={"mood": 4, "activities": [" Table Tennis ", "work", "work", " "],
                                      "prompts": {"grateful": ["sun", "tea", ""], "great": "a win"}})
    assert r.status_code == 200
    day = api.get(f"/days/{d}").json()
    assert day["mood"] == 4 and day["activities"] == ["table tennis", "work"]
    assert day["prompts"] == {"grateful": ["sun", "tea", ""], "great": "a win"}
    assert day["suggestions"][0] == "table tennis" and "exercise" in day["suggestions"]
    assert len(day["messages"]) == 2

    api.patch(f"/days/{d}", json={"prompts": {"better": "sleep more"}})  # merges, keeps the morning answers
    assert api.get(f"/days/{d}").json()["prompts"]["great"] == "a win"
    assert api.patch(f"/days/{d}", json={"mood": None}).json()["mood"] is None

    assert api.patch(f"/days/{d}", json={"mood": 6}).status_code == 422
    assert api.patch(f"/days/{d}", json={"prompts": {"secret": "x"}}).status_code == 422
    assert api.patch(f"/days/{(today() + timedelta(days=3)).isoformat()}", json={"mood": 3}).status_code == 422


def test_lifelog_sees_todays_journal(api, fake_llm):
    api.patch(f"/days/{today().isoformat()}", json={"mood": 2, "activities": ["work"]})
    say(api, "Long day")
    assert "mood low (2 of 5); did: work" in fake_llm["profiles"][-1]


def test_lifelog_writes_the_entry_but_never_over_yours(api, fake_llm):
    d = today().isoformat()
    say(api, "Rematch went badly")
    assert api.get(f"/days/{d}").json()["stale"] is True

    entry = api.post(f"/days/{d}/write").json()
    assert entry["text"] == "Wrote about 1 things." and entry["text_by"] == "ai"
    assert fake_llm["entries"][-1][2] == [m for m in api.get(f"/days/{d}").json()["messages"] if m["role"] == "user"]
    assert api.get(f"/days/{d}").json()["stale"] is False

    say(api, "Feeling better now")
    assert api.get(f"/days/{d}").json()["stale"] is True  # new chat since Buddy's draft

    api.patch(f"/days/{d}", json={"text": "My own words."})
    assert api.get(f"/days/{d}").json()["stale"] is False
    assert api.post(f"/days/{d}/write").status_code == 409
    assert api.post(f"/days/{d}/write?force=true").json()["text_by"] == "ai"
    assert api.patch(f"/days/{d}", json={"text": "  "}).json()["text_by"] is None


def test_write_needs_something_to_write_from(api):
    assert api.post(f"/days/{today().isoformat()}/write").status_code == 422


def test_entry_writer_gets_a_capped_days_chat(monkeypatch):
    sent = []
    monkeypatch.setattr(llm, "_write", lambda system, prompt, effort: sent.append(prompt) or "Entry.")
    day = [{"role": "user", "text": "Morning run."}, *[{"role": "user", "text": "x" * 4000}] * 100,
           {"role": "user", "text": "Late call with mum."}]
    llm.write_entry("Monday 30 November 2026", "", day)
    assert "User: Morning run." in sent[0] and "Late call with mum." not in sent[0]  # 400,000 chars cut, start kept
    assert len(sent[0]) < 25_000


def test_calendar_summary(api):
    d = today()
    say(api, "hi")
    api.patch(f"/days/{(d - timedelta(days=2)).isoformat()}", json={"mood": 5})
    days = api.get(f"/days?start={(d - timedelta(days=7)).isoformat()}&end={d.isoformat()}").json()
    assert [(x["day"], x["mood"], x["messages"]) for x in days] == [
        ((d - timedelta(days=2)).isoformat(), 5, 0),
        (d.isoformat(), None, 2),
    ]
    assert api.get(f"/days?start={d.isoformat()}&end={(d - timedelta(days=1)).isoformat()}").status_code == 422


def test_insights_streak_and_mood_patterns(api):
    d = today()
    moods = [(5, ["table tennis"]), (5, ["table tennis", "work"]), (4, ["table tennis"]),
             (2, ["work"]), (3, []), (2, ["work"])]
    for i, (mood, activities) in enumerate(moods):
        api.patch(f"/days/{(d - timedelta(days=i)).isoformat()}", json={"mood": mood, "activities": activities})
    data = api.get("/insights").json()
    assert data["streak"] == {"current": 6, "longest": 6}
    assert data["days_journaled"] == 6
    tennis = next(p for p in data["patterns"] if p["activity"] == "table tennis")
    assert (tennis["with"], tennis["without"], tennis["days"]) == (4.7, 2.3, 3)
    assert len(data["year"]) == 6


def test_streak_rules():
    d = date(2026, 10, 19)
    assert main._streak({d, d - timedelta(days=1), d - timedelta(days=3)}, d) == {"current": 2, "longest": 2}
    assert main._streak({d - timedelta(days=1), d - timedelta(days=2)}, d)["current"] == 2  # today not done yet
    assert main._streak({d - timedelta(days=2)}, d)["current"] == 0


def days(first: date, last: date) -> dict:
    return {"first_day": first.isoformat(), "last_day": last.isoformat()}


def test_look_back_over_a_week_or_picked_days(api, fake_llm):
    monday = today() - timedelta(days=today().weekday())
    week = days(monday, monday + timedelta(days=6))
    assert api.post("/reflections", json=week).status_code == 422  # nothing logged yet
    api.patch(f"/days/{today().isoformat()}", json={"mood": 4, "prompts": {"good": ["won a game"]}})
    say(api, "Won a game at last")

    r = api.post("/reflections", json=week)
    assert r.status_code == 201 and r.json()["content"]["summary"] == "A good week."
    assert "won a game" in fake_llm["reflections"][-1] and "Won a game at last" in fake_llm["reflections"][-1]
    api.post("/reflections", json=week)  # the same days again replace it
    three = days(today() - timedelta(days=2), today())
    assert api.post("/reflections", json=three).status_code == 201  # other days are another look back
    assert [(x["first_day"], x["last_day"]) for x in api.get("/reflections").json()] == sorted(
        [(week["first_day"], week["last_day"]), (three["first_day"], three["last_day"])], key=lambda x: x[::-1],
        reverse=True)

    assert api.post("/reflections", json=days(today(), today() - timedelta(days=1))).status_code == 422  # backwards
    assert api.post("/reflections", json=days(today() - timedelta(days=31), today())).status_code == 422  # 32 days
    assert api.post("/reflections", json=days(today() + timedelta(days=1), today() + timedelta(days=2))).status_code == 422
    assert "reflections" in api.get("/me/export").json()


def test_entries_and_reflections_count_toward_the_daily_limit(api, monkeypatch):
    monkeypatch.setattr(main, "DAILY_LIMIT", 2)
    monday = today() - timedelta(days=today().weekday())
    say(api, "Won a game at last")
    assert api.post(f"/days/{today().isoformat()}/write").status_code == 200
    assert api.post(f"/days/{today().isoformat()}/write").status_code == 429
    assert api.post("/reflections", json=days(monday, monday + timedelta(days=6))).status_code == 429
    assert say(api, "And another").status_code == 429  # one budget for every model call


def test_entries_and_reflections_are_rate_limited(api):
    monday = today() - timedelta(days=today().weekday())
    say(api, "Won a game at last")
    week = days(monday, monday + timedelta(days=6))
    for path, body in ((f"/days/{today().isoformat()}/write", None), ("/reflections", week)):
        assert all(api.post(path, json=body).status_code in (200, 201) for _ in range(10))
        assert api.post(path, json=body).status_code == 429


# --- passcode lock ---


def test_passcode_lock(api):
    assert api.get("/me").json()["pin_enabled"] is False
    assert api.put("/me/pin", json={"pin": "12a4"}).status_code == 422
    unlock = api.put("/me/pin", json={"pin": "2468"}).json()["unlock"]
    assert api.get("/me").status_code == 423  # locked without the unlock token
    assert api.get("/me", headers={"x-unlock": unlock}).json()["pin_enabled"] is True

    assert api.post("/unlock", json={"pin": "1111"}).status_code == 403
    fresh = api.post("/unlock", json={"pin": "2468"}).json()["unlock"]
    assert api.get("/me", headers={"x-unlock": unlock}).status_code == 423  # the older session is replaced
    h = {"x-unlock": fresh}
    assert api.post("/me/pin/disable", json={"pin": "0000"}, headers=h).status_code == 403
    assert api.put("/me/pin", json={"pin": "1357"}, headers=h).status_code == 403  # changing needs the current one
    h = {"x-unlock": api.put("/me/pin", json={"pin": "1357", "current": "2468"}, headers=h).json()["unlock"]}

    assert api.post("/lock").status_code == 204
    assert api.get("/me", headers=h).status_code == 423  # "lock now" ends the session
    h = {"x-unlock": api.post("/unlock", json={"pin": "1357"}).json()["unlock"]}
    assert api.post("/me/pin/disable", json={"pin": "1357"}, headers=h).status_code == 204
    assert api.get("/me").status_code == 200


def test_passcode_pauses_grow_then_only_the_account_password_helps(api):
    api.put("/me/pin", json={"pin": "2468"})

    def five_misses():
        for _ in range(5):
            assert api.post("/unlock", json={"pin": "0000"}).status_code == 403

    def wait_out() -> timedelta:
        with Session.begin() as s:  # skip the pause, but say how long it was
            lock = s.get(Lock, user_id(api))
            pause, lock.blocked_until = lock.blocked_until - now(), now() - timedelta(seconds=1)
        return pause

    five_misses()
    assert api.post("/unlock", json={"pin": "2468"}).status_code == 429  # even the right one waits
    first = wait_out()
    five_misses()
    assert wait_out() > first  # each pause is longer than the last
    five_misses()
    wait_out()
    refused = api.post("/unlock", json={"pin": "2468"})  # 15 guesses in all: no more, not even after a wait
    assert refused.status_code == 429 and "account password" in refused.json()["detail"]
    assert api.post("/me/pin/reset", json={"password": PASSWORD}).status_code == 204
    assert api.get("/me").status_code == 200


def test_changing_or_turning_off_the_passcode_counts_misses_too(api):
    h = {"x-unlock": api.put("/me/pin", json={"pin": "2468"}).json()["unlock"]}
    for guess in ["0000", "1111", "2222"]:
        assert api.put("/me/pin", json={"pin": "1357", "current": guess}, headers=h).status_code == 403
    for guess in ["3333", "4444"]:
        assert api.post("/me/pin/disable", json={"pin": guess}, headers=h).status_code == 403
    assert api.put("/me/pin", json={"pin": "1357", "current": "2468"}, headers=h).status_code == 429
    assert api.post("/me/pin/disable", json={"pin": "2468"}, headers=h).status_code == 429


def test_locked_journal_hides_everything(api):
    say(api, "secret")
    api.put("/me/pin", json={"pin": "2468"})
    for path in ["/notifications", "/profile", "/conversations", "/insights", "/me/export", "/tags",
                 f"/days/{today().isoformat()}", "/search?q=secret"]:
        assert api.get(path).status_code == 423, path
    assert say(api, "hi").status_code == 423
    assert api.request("DELETE", "/users/me", json={"password": PASSWORD}).status_code == 423


# --- on this day ---


def test_on_this_day(api):
    api.patch("/days/2026-03-24", json={"text": "A week before."})
    api.patch("/days/2026-02-28", json={"mood": 4})  # 31 March, one month back, is 28 February
    api.patch("/days/2025-03-31", json={"mood": 2, "activities": ["work"]})
    api.patch("/days/2024-03-30", json={"mood": 5})  # not the same date: left out
    memories = api.get("/days/2026-03-31/memories").json()
    assert [(m["label"], m["day"]) for m in memories] == [
        ("A week ago", "2026-03-24"), ("A month ago", "2026-02-28"), ("A year ago", "2025-03-31")]
    assert memories[0]["text"] == "A week before." and memories[2]["mood"] == 2


# --- search + tags ---


def test_search_and_tags(api):
    d, y = today().isoformat(), (today() - timedelta(days=1)).isoformat()
    say(api, "Bilal chopped everything again")
    api.patch(f"/days/{d}", json={"mood": 3, "activities": ["table tennis"]})
    api.patch(f"/days/{y}", json={"mood": 5, "activities": ["guitar", "table tennis"],
                                  "text": "Long guitar session in the park.", "prompts": {"grateful": ["Bilal's advice"]}})

    hits = api.get("/search?q=BILAL").json()
    assert [r["day"] for r in hits["results"]] == [d, y]
    assert hits["results"][0]["snippets"][0] == {"source": "chat", "text": "Bilal chopped everything again"}
    assert hits["results"][1]["snippets"][0]["source"] == "prompt"
    assert [r["day"] for r in api.get("/search?tag=guitar").json()["results"]] == [y]
    assert [r["day"] for r in api.get("/search?q=bilal&mood=3").json()["results"]] == [d]
    assert api.get("/search").status_code == 422
    assert api.get("/search?q=a").status_code == 422
    assert api.get("/tags").json()[0] == {"tag": "table tennis", "days": 2}


def test_snippet_trims_around_the_match():
    snippet = main._snippet("a" * 100 + "needle" + "b" * 100, "NEEDLE")
    assert snippet.startswith("...") and snippet.endswith("...") and "needle" in snippet


# --- photos ---


def jpeg(w: int, h: int, orientation: int | None = None) -> bytes:
    exif = Image.Exif()
    exif[0x0110] = "Test phone"  # camera model, stands in for any metadata (GPS included)
    if orientation:
        exif[0x0112] = orientation
    out = io.BytesIO()
    Image.new("RGB", (w, h), (200, 80, 20)).save(out, "JPEG", exif=exif)
    return out.getvalue()


def test_photos(api):
    d = today().isoformat()
    first = api.post(f"/days/{d}/photos", content=jpeg(300, 100, orientation=6)).json()
    assert (first["width"], first["height"]) == (100, 300)  # turned upright
    stored = Image.open(io.BytesIO(api.get(f"/photos/{first['id']}").content))
    assert stored.format == "WEBP" and not stored.getexif()  # metadata gone

    big = api.post(f"/days/{d}/photos", content=jpeg(4000, 3000)).json()
    assert max(big["width"], big["height"]) == 2000
    assert api.post(f"/days/{d}/photos", content=b"not a photo").status_code == 422
    assert api.post(f"/days/{d}/photos", content=b"x" * (main.MAX_PHOTO_BYTES + 1)).status_code == 413
    for _ in range(4):
        api.post(f"/days/{d}/photos", content=jpeg(50, 50))
    assert api.post(f"/days/{d}/photos", content=jpeg(50, 50)).status_code == 409  # six a day
    assert len(api.get(f"/days/{d}").json()["photos"]) == 6

    stranger_headers = stranger(api)
    assert api.get(f"/photos/{first['id']}", headers=stranger_headers).status_code == 404
    assert api.delete(f"/photos/{first['id']}", headers=stranger_headers).status_code == 404
    assert api.delete(f"/photos/{first['id']}").status_code == 204
    assert len(api.get(f"/days/{d}").json()["photos"]) == 5
    assert api.get(f"/days?start={d}&end={d}").json()[0]["photos"] == 5
    assert api.get("/me/export").json()["photos"][0]["data_url"].startswith("data:image/webp;base64,")
    assert api.get(f"/days/{d}/memories").status_code == 200


def test_photo_size_is_checked_before_decoding(api, monkeypatch):
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 1_000_000)
    d = today().isoformat()
    # Between one and two times the limit Pillow only warns and decodes it anyway.
    assert api.post(f"/days/{d}/photos", content=jpeg(1100, 1000)).status_code == 422
    assert api.post(f"/days/{d}/photos", content=jpeg(1000, 1000)).status_code == 201


def test_photo_space_is_capped_per_account(api, monkeypatch):
    old_day = (today() - timedelta(days=400)).isoformat()  # adding photos to old days is fine
    first = api.post(f"/days/{old_day}/photos", content=jpeg(50, 50)).json()
    monkeypatch.setattr(main, "PHOTO_SPACE", len(api.get(f"/photos/{first['id']}").content) + 10)
    full = api.post(f"/days/{today().isoformat()}/photos", content=jpeg(50, 50))
    assert full.status_code == 507 and "full" in full.json()["detail"]
    assert api.post(f"/days/{today().isoformat()}/photos", content=jpeg(50, 50), headers=stranger(api)).status_code == 201
    api.delete(f"/photos/{first['id']}")
    assert api.post(f"/days/{today().isoformat()}/photos", content=jpeg(50, 50)).status_code == 201


def test_photo_uploads_are_rate_limited(api):
    for _ in range(60):
        assert api.post(f"/days/{today().isoformat()}/photos", content=b"not a photo").status_code == 422
    assert api.post(f"/days/{today().isoformat()}/photos", content=jpeg(50, 50)).status_code == 429


def test_photo_decoding_is_bounded_process_wide(api, monkeypatch):
    entered, done = threading.Semaphore(0), threading.Event()

    def save(user_id, day, data):
        entered.release()
        done.wait(5)
        return {"id": 1}

    monkeypatch.setattr(main, "_save_photo", save)
    url, others = f"/days/{today().isoformat()}/photos", [stranger(api), stranger(api)]
    statuses = []
    busy = [threading.Thread(target=lambda h=h: statuses.append(api.post(url, content=b"x", headers=h).status_code))
            for h in others]
    for t in busy:
        t.start()
    assert entered.acquire(timeout=5) and entered.acquire(timeout=5)
    full = api.post(url, content=b"x")  # a third account, so no per-account limit is what stops it
    assert full.status_code == 503 and full.headers["Retry-After"]
    done.set()
    for t in busy:
        t.join()
    assert statuses == [201, 201]
    assert api.post(url, content=b"x").status_code == 201  # slots given back

# --- the real SDK call shape, against a fake HTTP server (no API key needed) ---


@pytest.fixture
def fake_api(monkeypatch):
    sent = []
    answers = []

    def handler(request):
        sent.append({"body": json.loads(request.content), "beta": request.headers.get("anthropic-beta")})
        text, stop = answers.pop(0)
        return httpx2.Response(200, json={
            "id": "msg_1", "type": "message", "role": "assistant", "model": llm.MODEL,
            "content": [{"type": "text", "text": text}] if text else [],
            "stop_reason": stop, "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1},
        })

    fake = anthropic.Anthropic(api_key="test", http_client=httpx2.Client(transport=httpx2.MockTransport(handler)))
    monkeypatch.setattr(llm, "client", lambda: fake)
    return sent, answers


def test_reply_request_shape(fake_api):
    sent, answers = fake_api
    answers.append((" Nice one. ", "end_turn"))
    assert llm.reply("profile", [{"role": "user", "text": "hi", "at": "x"}]) == "Nice one."
    body = sent[0]["body"]
    assert body["model"] == "claude-opus-5-5" and body["fallbacks"] == "default"
    assert body["messages"] == [{"role": "user", "content": "hi"}]
    assert "server-side-fallback-2026-07-01" in sent[0]["beta"]


def test_empty_reply_raises(fake_api):
    _, answers = fake_api
    answers.append(("", "end_turn"))
    with pytest.raises(llm.EmptyReply):
        llm.reply("p", [{"role": "user", "text": "hi", "at": "x"}])


def test_reply_refusal_gets_canned_answer(fake_api):
    _, answers = fake_api
    answers.append(("", "refusal"))
    assert llm.reply("p", [{"role": "user", "text": "hi", "at": "x"}]) == llm.REFUSAL_REPLY


def test_recalled_messages_reach_the_system_prompt(fake_api):
    sent, answers = fake_api
    answers.append(("Again?", "end_turn"))
    llm.reply("profile", [{"role": "user", "text": "shoulder again", "at": "x"}],
              [{"day": "Tuesday 13 October 2026", "title": "Leg day", "text": "Shoulder twinged on squats"}])
    system = sent[0]["body"]["system"][1]["text"]
    assert system.startswith("profile\n\nThings they said in earlier chats")
    assert '- Tuesday 13 October 2026, "Leg day": Shoulder twinged on squats' in system


def test_extract_parses_structured_output(fake_api):
    sent, answers = fake_api
    result = {"statements": [statement("Played chess", category="interest", topic="chess")], "open_thread": "Did you win?"}
    answers.append((json.dumps(result), "end_turn"))
    assert llm.extract({"chess": ["opening"]}, {"Bilal": ["relation"]}, [], [{"role": "user", "text": "Played chess"}]) == result
    prompt = sent[0]["body"]["messages"][0]["content"]
    assert "chess: opening" in prompt and "Bilal: relation" in prompt  # what is stored reaches the model
    assert sent[0]["body"]["output_config"]["format"]["type"] == "json_schema"


def test_a_stuck_model_call_gives_up_within_two_minutes(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    llm.client.cache_clear()
    try:
        assert (llm.client().timeout, llm.client().max_retries) == (60, 1)  # SDK default: 10 minutes, 2 retries
    finally:
        llm.client.cache_clear()


# --- local dev path: Claude Code CLI on the developer's own login ---


def test_cli_path_runs_with_tools_off(monkeypatch, tmp_path):
    fake = tmp_path / "fake_claude.py"
    fake.write_text(
        "import json, sys\n"
        f"open({str(tmp_path / 'args.json')!r}, 'w').write(json.dumps({{'argv': sys.argv[1:], 'stdin': sys.stdin.read()}}))\n"
        "print(json.dumps({'is_error': False, 'result': ' Hey! ', 'structured_output': {'statements': [], 'open_thread': ''}}))\n"
    )
    monkeypatch.setattr(llm, "CLAUDE_CMD", f"{sys.executable} {fake}")

    assert llm.reply("Today is Monday.", [{"role": "user", "text": "Long day", "at": "x"}]) == "Hey!"
    sent = json.loads((tmp_path / "args.json").read_text())
    argv = sent["argv"]
    assert argv[argv.index("--tools") + 1] == ""  # no file or shell access from user text
    assert argv[argv.index("--setting-sources") + 1] == ""
    assert "Today is Monday." in argv[argv.index("--system-prompt") + 1]
    assert "User: Long day" in sent["stdin"]

    assert llm.extract({}, {}, [], [{"role": "user", "text": "Long day"}]) == {"statements": [], "open_thread": ""}


def test_cli_runs_from_the_home_dir_not_shared_tmp(monkeypatch):
    seen = {}

    def run(cmd, **kwargs):
        seen.update(kwargs)
        return SimpleNamespace(returncode=0, stdout=json.dumps({"is_error": False, "result": "Hey"}), stderr="")

    monkeypatch.setattr(llm, "CLAUDE_CMD", "npx -y @anthropic-ai/claude-code")
    monkeypatch.setattr(llm.subprocess, "run", run)
    assert llm._write("system", "Long day", "low") == "Hey"
    assert seen["cwd"] == os.path.expanduser("~")  # npx in /tmp runs a package or .npmrc another local user planted


def test_voice_note_becomes_text(api, monkeypatch):
    heard = []

    def transcribe(audio):
        heard.append(audio)
        if audio == b"noise":
            raise voice.Unusable
        return "Went for a run before work."

    monkeypatch.setattr(voice, "transcribe", transcribe)
    assert api.post("/transcribe", content=b"audio").json() == {"text": "Went for a run before work."}
    assert api.post("/transcribe", content=b"noise").status_code == 422
    assert api.post("/transcribe", content=b"x" * (main.MAX_VOICE_BYTES + 1)).status_code == 413
    assert heard == [b"audio", b"noise"]  # the oversized one never reached Whisper
    del api.headers["Authorization"]
    assert api.post("/transcribe", content=b"audio").status_code == 401


def wav(seconds: float) -> bytes:
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(8000)
        w.writeframes(b"\0\0" * int(seconds * 8000))
    return out.getvalue()


def test_long_voice_notes_are_refused_before_whisper_runs(monkeypatch):
    heard = []

    def whisper(audio, vad_filter):
        heard.append(audio)
        return iter([SimpleNamespace(text=" Hello there. ")]), SimpleNamespace(duration=99)

    monkeypatch.setattr(voice, "_model", lambda: SimpleNamespace(transcribe=whisper))
    monkeypatch.setattr(voice, "MAX_SECONDS", 2)
    with pytest.raises(voice.Unusable):
        voice.transcribe(wav(3))
    assert heard == []  # decoding stopped at 2 seconds; Whisper never got it
    assert voice.transcribe(wav(1)) == "Hello there."
    assert heard[0].dtype == "float32" and len(heard[0]) == 16000  # one second at 16 kHz
    for unusable in (b"not audio", jpeg(8, 8)):  # the photo has no audio stream at all
        with pytest.raises(voice.Unusable):
            voice.transcribe(unusable)


# --- request size ---


def chunked_post(path: str, chunks: int, headers: dict) -> tuple[int, int]:
    """POSTs `chunks` 1 MB chunks with no content-length straight to the app; returns (status, chunks it read)."""
    read, status = 0, None

    async def receive():
        nonlocal read
        read += 1
        return {"type": "http.request", "body": b"x" * 1024 * 1024, "more_body": read < chunks}

    async def send(message):
        nonlocal status
        status = message.get("status", status)

    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST", "scheme": "http",
             "path": path, "raw_path": path.encode(), "query_string": b"", "root_path": "", "client": ("127.0.0.1", 1),
             "server": ("test", 80), "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()]}
    asyncio.run(main.app(scope, receive, send))
    return status, read


def test_request_bodies_are_cut_off_at_the_limit_even_without_a_content_length(api, monkeypatch):
    big_json = b'{"email": "' + b"x" * main.MAX_BODY_BYTES + b'", "password": "x"}'
    assert api.post("/auth/login", content=big_json, headers={"content-type": "application/json"}).status_code == 413
    # Chunked: reading stops one chunk past the limit instead of taking in all 20 MB first.
    assert chunked_post("/auth/login", 20, {"content-type": "application/json"}) == (413, 2)
    auth = {"authorization": api.headers["Authorization"]}
    assert chunked_post(f"/days/{today().isoformat()}/photos", 30, auth) == (413, 13)
    assert chunked_post("/transcribe", 30, auth) == (413, 6)
    # Photos and voice notes keep their own, bigger limits.
    padded = jpeg(50, 50) + b"\0" * 2 * main.MAX_BODY_BYTES  # bytes after the end of a JPEG are ignored
    assert api.post(f"/days/{today().isoformat()}/photos", content=padded).status_code == 201
    monkeypatch.setattr(voice, "transcribe", lambda audio: f"{len(audio)} bytes")
    assert api.post("/transcribe", content=b"x" * 2 * main.MAX_BODY_BYTES).status_code == 200
