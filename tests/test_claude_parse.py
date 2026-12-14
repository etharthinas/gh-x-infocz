"""Claude 대화 JSON 파서 점검 (외부 호출 없음): python tests/test_claude_parse.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from crawler.channels.claude import parse_conversation


def tree(*blocks):
    return {"model": "claude-opus-5-5", "chat_messages": [{"sender": "assistant", "content": list(blocks)}]}


def test_old_format():
    net = parse_conversation(tree(
        {"type": "tool_use", "name": "web_search", "input": {"query": "q1"}},
        {"type": "tool_result", "name": "web_search", "content": [{"type": "knowledge", "url": "https://a.com", "title": "A"}]},
        {"type": "text", "text": "답", "citations": [{"url": "https://a.com", "title": "A"}]},
    ))
    assert net["fanouts"] == ["q1"]
    assert [c.url for c in net["citations"]] == ["https://a.com"]
    assert net["url_query"] == {"https://a.com": "q1"}


def test_websearch_format():  # 2026-12-10부터
    net = parse_conversation(tree(
        {"type": "tool_use", "name": "WebSearch", "input": {"mode": "standard", "query": "q2"}},
        {"type": "tool_result", "name": "WebSearch", "content": [{"type": "text", "text": "Title A\nhttps://a.com/x\n\nTitle B\nhttps://b.com\n"}]},
        {"type": "tool_use", "name": "WebFetch", "input": {"url": "https://c.com"}},
        {"type": "tool_result", "name": "WebFetch", "content": [{"type": "text", "text": "page\nhttps://c.com"}]},
        {"type": "text", "text": "답\n\nSources:\n- [A](https://a.com/x)", "citations": []},
    ))
    assert net["fanouts"] == ["q2"]
    assert [(r["url"], r["title"]) for r in net["search_results"]] == [("https://a.com/x", "Title A"), ("https://b.com", "Title B")]
    assert [c.url for c in net["citations"]] == ["https://a.com/x"]
    assert net["url_query"]["https://a.com/x"] == "q2"


def test_no_citations():
    net = parse_conversation(tree({"type": "tool_use", "name": "WebSearch", "input": {"query": "q"}}, {"type": "text", "text": "답", "citations": []}))
    assert net["citations"] == [] and net["fanouts"] == ["q"]


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
