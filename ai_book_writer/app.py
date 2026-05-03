#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
AI Book Writer - Web Application
================================
A complete web-based book generation tool.

Features:
- Configure AI provider (Ollama local or OpenAI-compatible API)
- Generate book outline from title/topic
- Edit outline visually (add/remove/reorder chapters)
- Generate chapters one by one or in batch
- Merge and export final manuscript

Usage:
    python app.py
    Then open http://localhost:5000 in your browser
"""

import json
import os
import re
import time
import urllib.request
import urllib.error
from pathlib import Path
from datetime import datetime
from threading import Thread

from flask import Flask, render_template, request, jsonify, send_file

app = Flask(__name__)

# Global state for generation progress
_generation_state = {
    "is_generating": False,
    "current_chapter": 0,
    "total_chapters": 0,
    "chapter_status": {},  # chapter_num: "pending" | "generating" | "done" | "error"
    "logs": [],
}


def _log(message):
    """Add a log message with timestamp."""
    ts = datetime.now().strftime("%H:%M:%S")
    _generation_state["logs"].append(f"[{ts}] {message}")
    print(f"[{ts}] {message}")


def call_ollama(prompt, model, host="http://localhost:11434"):
    """Call local Ollama API."""
    url = f"{host}/api/generate"
    data = json.dumps({
        "model": model,
        "prompt": prompt,
        "stream": False,
        "options": {
            "temperature": 0.7,
            "num_predict": 4000,
        }
    }).encode('utf-8')

    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"}, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=300) as response:
            result = json.loads(response.read().decode('utf-8'))
            return result.get('response', '')
    except Exception as e:
        raise Exception(f"Ollama error: {str(e)}")


def call_openai_compatible(prompt, api_key, model, base_url):
    """Call OpenAI-compatible API."""
    url = f"{base_url}/chat/completions"
    data = json.dumps({
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.7,
        "max_tokens": 4000,
    }).encode('utf-8')

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }

    req = urllib.request.Request(url, data=data, headers=headers, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=120) as response:
            result = json.loads(response.read().decode('utf-8'))
            return result['choices'][0]['message']['content']
    except urllib.error.HTTPError as e:
        error_body = e.read().decode('utf-8')
        raise Exception(f"API error {e.code}: {error_body}")
    except Exception as e:
        raise Exception(f"API error: {str(e)}")


def call_ai(prompt, config):
    """Route to correct AI provider."""
    provider = config.get("provider", "ollama")
    if provider == "ollama":
        return call_ollama(prompt, config["model"], config.get("host", "http://localhost:11434"))
    else:
        return call_openai_compatible(prompt, config["api_key"], config["model"], config["base_url"])


def generate_outline(config, book_info):
    """Generate a book outline from book info."""
    title = book_info["title"]
    topic = book_info.get("topic", title)
    target_words = book_info.get("target_words", 25000)
    audience = book_info.get("audience", "general readers")
    tone = book_info.get("tone", "conversational")
    num_chapters = book_info.get("num_chapters", 10)

    prompt = f"""You are an expert book outline designer. Create a detailed book outline.

BOOK TITLE: {title}
TOPIC: {topic}
TARGET AUDIENCE: {audience}
WRITING TONE: {tone}
TARGET TOTAL WORD COUNT: {target_words} words
NUMBER OF CHAPTERS: {num_chapters}

Create an outline with exactly {num_chapters} chapters. For each chapter, provide:
1. Chapter number
2. Chapter title (compelling and clear)
3. Chapter outline (2-3 sentences describing what the chapter covers)
4. Target word count for this chapter

Make the outline flow logically from introduction to conclusion.
Distribute word counts so the total is approximately {target_words}.

IMPORTANT: Respond ONLY with a valid JSON object in this exact format:
{{
  "chapters": [
    {{
      "number": 1,
      "title": "Chapter Title",
      "outline": "What this chapter covers...",
      "target_words": 2500
    }}
  ]
}}

Do not include any other text before or after the JSON."""

    response = call_ai(prompt, config)

    # Extract JSON from response
    json_match = re.search(r'\{.*\}', response, re.DOTALL)
    if not json_match:
        raise Exception("Could not parse outline JSON from AI response")

    outline = json.loads(json_match.group())
    return outline


def generate_chapter_content(config, book_info, chapter):
    """Generate content for a single chapter."""
    title = book_info["title"]
    audience = book_info.get("audience", "general readers")
    tone = book_info.get("tone", "conversational")
    forbidden = book_info.get("forbidden_words", [])
    science_terms = book_info.get("science_explanations", "")
    actions = book_info.get("action_items_per_chapter", 3)

    forbidden_str = ", ".join(forbidden) if forbidden else "none"

    prompt = f"""You are writing Chapter {chapter['number']} of a book.

BOOK TITLE: {title}
TARGET AUDIENCE: {audience}
WRITING TONE: {tone}

CHAPTER {chapter['number']}: {chapter['title']}

CHAPTER OUTLINE:
{chapter['outline']}

WRITING REQUIREMENTS:
1. Target length: {chapter['target_words']} words.
2. Include at least {actions} immediately actionable steps or exercises.
3. Explain using modern science: {science_terms}
4. AVOID these words entirely: {forbidden_str}
5. No religious or mystical language. Keep it practical.
6. Conversational, direct style — like advice from a knowledgeable friend.
7. Short paragraphs, bullet points, clear subheadings.
8. Include a brief chapter summary at the end.
9. Do NOT include the chapter number or title as a heading.

Write the complete chapter now."""

    return call_ai(prompt, config)


def generate_introduction(config, book_info, chapters):
    """Generate book introduction/foreword."""
    title = book_info["title"]
    audience = book_info.get("audience", "general readers")
    tone = book_info.get("tone", "conversational")
    chapter_titles = "\n".join([f"- {c['title']}" for c in chapters])

    prompt = f"""Write an INTRODUCTION for the book "{title}".

TARGET: {audience}
TONE: {tone}
LENGTH: 800-1200 words

The book covers these chapters:
{chapter_titles}

Content should:
- Hook the reader with a relatable problem
- Establish credibility
- Preview what the book covers
- Set expectations
- End with encouragement

Do NOT include a heading at the top."""

    return call_ai(prompt, config)


def generate_conclusion(config, book_info, chapters):
    """Generate book conclusion."""
    title = book_info["title"]
    audience = book_info.get("audience", "general readers")
    tone = book_info.get("tone", "conversational")

    prompt = f"""Write a CONCLUSION for the book "{title}".

TARGET: {audience}
TONE: {tone}
LENGTH: 800-1200 words

Content should:
- Summarize the core message
- Remind readers small consistent actions beat perfect plans
- Encourage them to pick 2-3 practices to start
- Final encouraging note
- Do NOT introduce new concepts

Do NOT include a heading at the top."""

    return call_ai(prompt, config)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/test_connection", methods=["POST"])
def test_connection():
    """Test AI connection."""
    config = request.json
    try:
        result = call_ai("Say 'Connection successful' and nothing else.", config)
        return jsonify({"success": True, "response": result})
    except Exception as e:
        return jsonify({"success": False, "error": str(e)})


@app.route("/api/generate_outline", methods=["POST"])
def api_generate_outline():
    """Generate book outline."""
    data = request.json
    config = data["config"]
    book_info = data["book_info"]

    try:
        outline = generate_outline(config, book_info)
        return jsonify({"success": True, "outline": outline})
    except Exception as e:
        return jsonify({"success": False, "error": str(e)})


@app.route("/api/generate_chapter", methods=["POST"])
def api_generate_chapter():
    """Generate a single chapter."""
    data = request.json
    config = data["config"]
    book_info = data["book_info"]
    chapter = data["chapter"]

    try:
        content = generate_chapter_content(config, book_info, chapter)
        word_count = len(content.split())
        return jsonify({
            "success": True,
            "content": content,
            "word_count": word_count
        })
    except Exception as e:
        return jsonify({"success": False, "error": str(e)})


@app.route("/api/generate_intro", methods=["POST"])
def api_generate_intro():
    """Generate introduction."""
    data = request.json
    try:
        content = generate_introduction(data["config"], data["book_info"], data["chapters"])
        return jsonify({"success": True, "content": content, "word_count": len(content.split())})
    except Exception as e:
        return jsonify({"success": False, "error": str(e)})


@app.route("/api/generate_conclusion", methods=["POST"])
def api_generate_conclusion():
    """Generate conclusion."""
    data = request.json
    try:
        content = generate_conclusion(data["config"], data["book_info"], data["chapters"])
        return jsonify({"success": True, "content": content, "word_count": len(content.split())})
    except Exception as e:
        return jsonify({"success": False, "error": str(e)})


@app.route("/api/batch_generate", methods=["POST"])
def api_batch_generate():
    """Start batch generation in background."""
    data = request.json
    config = data["config"]
    book_info = data["book_info"]
    chapters = data["chapters"]
    include_intro = data.get("include_intro", True)
    include_conclusion = data.get("include_conclusion", True)

    global _generation_state
    _generation_state = {
        "is_generating": True,
        "current_chapter": 0,
        "total_chapters": len(chapters) + (1 if include_intro else 0) + (1 if include_conclusion else 0),
        "chapter_status": {},
        "logs": [],
    }

    def generate_all():
        try:
            # Generate introduction
            if include_intro:
                _log("Generating Introduction...")
                _generation_state["chapter_status"]["intro"] = "generating"
                try:
                    intro = generate_introduction(config, book_info, chapters)
                    _generation_state["chapter_status"]["intro"] = {"status": "done", "content": intro, "word_count": len(intro.split())}
                    _log(f"Introduction done: {len(intro.split())} words")
                except Exception as e:
                    _generation_state["chapter_status"]["intro"] = {"status": "error", "error": str(e)}
                    _log(f"Introduction error: {str(e)}")

            # Generate chapters
            for i, chapter in enumerate(chapters):
                _generation_state["current_chapter"] = i + 1
                ch_key = f"ch{chapter['number']}"
                _generation_state["chapter_status"][ch_key] = "generating"
                _log(f"Generating Chapter {chapter['number']}: {chapter['title']}...")

                try:
                    content = generate_chapter_content(config, book_info, chapter)
                    _generation_state["chapter_status"][ch_key] = {
                        "status": "done",
                        "content": content,
                        "word_count": len(content.split())
                    }
                    _log(f"Chapter {chapter['number']} done: {len(content.split())} words")
                except Exception as e:
                    _generation_state["chapter_status"][ch_key] = {"status": "error", "error": str(e)}
                    _log(f"Chapter {chapter['number']} error: {str(e)}")

            # Generate conclusion
            if include_conclusion:
                _log("Generating Conclusion...")
                _generation_state["chapter_status"]["conclusion"] = "generating"
                try:
                    conclusion = generate_conclusion(config, book_info, chapters)
                    _generation_state["chapter_status"]["conclusion"] = {"status": "done", "content": conclusion, "word_count": len(conclusion.split())}
                    _log(f"Conclusion done: {len(conclusion.split())} words")
                except Exception as e:
                    _generation_state["chapter_status"]["conclusion"] = {"status": "error", "error": str(e)}
                    _log(f"Conclusion error: {str(e)}")

            _log("All chapters generated!")
        finally:
            _generation_state["is_generating"] = False

    thread = Thread(target=generate_all)
    thread.start()

    return jsonify({"success": True, "message": "Generation started"})


@app.route("/api/progress")
def api_progress():
    """Get generation progress."""
    return jsonify(_generation_state)


@app.route("/api/export", methods=["POST"])
def api_export():
    """Export final manuscript."""
    data = request.json
    book_info = data["book_info"]
    chapters_data = data["chapters_data"]  # dict of chapter_key -> {content, title, ...}

    output_dir = Path("exports")
    output_dir.mkdir(exist_ok=True)

    book_slug = re.sub(r'[^\w\s-]', '', book_info["title"]).strip().replace(' ', '_')[:50]
    filename = output_dir / f"{book_slug}_{datetime.now().strftime('%Y%m%d_%H%M')}.md"

    lines = []
    lines.append(f"# {book_info['title']}")
    if book_info.get("subtitle"):
        lines.append(f"## {book_info['subtitle']}")
    lines.append("")
    lines.append(f"*Generated on {datetime.now().strftime('%Y-%m-%d')}*")
    lines.append("")
    lines.append("---")
    lines.append("")

    # Introduction
    if "intro" in chapters_data:
        lines.append("# Introduction")
        lines.append("")
        lines.append(chapters_data["intro"]["content"])
        lines.append("")
        lines.append("---")
        lines.append("")

    # Chapters
    for key in sorted(chapters_data.keys()):
        if key.startswith("ch"):
            ch = chapters_data[key]
            lines.append(f"# {ch.get('title', key)}")
            lines.append("")
            lines.append(ch["content"])
            lines.append("")
            lines.append("---")
            lines.append("")

    # Conclusion
    if "conclusion" in chapters_data:
        lines.append("# Conclusion")
        lines.append("")
        lines.append(chapters_data["conclusion"]["content"])
        lines.append("")

    content = "\n".join(lines)
    with open(filename, 'w', encoding='utf-8') as f:
        f.write(content)

    return jsonify({"success": True, "filename": str(filename), "content": content})


@app.route("/api/download/<path:filename>")
def api_download(filename):
    """Download exported file."""
    return send_file(filename, as_attachment=True)


if __name__ == "__main__":
    print("=" * 60)
    print("AI Book Writer")
    print("=" * 60)
    print("Open your browser and go to: http://localhost:5000")
    print("=" * 60)
    app.run(host="0.0.0.0", port=5000, debug=False)
