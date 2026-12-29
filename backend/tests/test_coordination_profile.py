"""Disposable query profile. Run pytest -s to see the warmed HTTP medians."""
from statistics import median
from time import perf_counter

import pytest
from sqlalchemy import event

from tests.test_coordination import POLICY, PRIORITY, VERIFY, browser, write
from tests.test_sos_intake import CASES, SEARCH, SYNTHETIC, accepted, post, sos_setup, structured_envelope


@pytest.mark.integration
def test_coordination_read_profile(sos_setup):
    with browser(sos_setup) as client:
        scope = {"scope_id": str(sos_setup["scope_a"])}
        engine = client.app.state.engine
        def seed(count):
            for _ in range(count):
                case = accepted(post(client, structured_envelope(), SYNTHETIC))
            return case["case_id"]

        case_id = seed(10)
        write(client, sos_setup, "policy", policy=POLICY)
        write(client, sos_setup, "urgency", case_id=case_id, urgency="Routine")
        for _ in range(5):
            write(client, sos_setup, "confirm", case_id=case_id)
        queries = []

        def before(_conn, _cursor, sql, *_):
            queries.append(sql.split()[0])

        reads = {
            "directory": lambda: post(client, {"page_size": 10}, SEARCH),
            "detail": lambda: client.get(f"{CASES}/{case_id}"),
            "verification": lambda: post(client, {**scope, "page_size": 10}, VERIFY),
            "priority": lambda: post(client, {**scope, "page_size": 10}, PRIORITY),
        }
        baseline = {}
        for count in (10, 100):
            if count == 100:
                seed(90)
            event.listen(engine, "before_cursor_execute", before)
            try:
                for name, read in reads.items():
                    assert read().status_code == 200
                    elapsed = []
                    for _ in range(5):
                        queries.clear()
                        start = perf_counter()
                        result = read()
                        elapsed.append(1000 * (perf_counter() - start))
                        assert result.status_code == 200
                        body = result.json()
                        if name == "detail":
                            assert body["id"] == case_id and body["verified_needs"]
                            assert body["original"] == body["current"]
                        else:
                            assert body["total"] == count and len(body["items"]) == 10
                        assert queries and len(queries) == baseline.setdefault(name, len(queries))
                    print(f"{count} cases {name}: {len(queries)} SQL statements, {median(elapsed):.2f} ms median")
            finally:
                event.remove(engine, "before_cursor_execute", before)
