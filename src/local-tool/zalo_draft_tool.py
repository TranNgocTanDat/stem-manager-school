"""Local Zalo draft companion for STEM Manager. Python standard library only."""
from __future__ import annotations

import base64
from concurrent.futures import Future, ThreadPoolExecutor
import errno
import hashlib
import html
import json
import os
import re
import secrets
import shutil
import socket
import ctypes
import subprocess
import sys
import threading
import tempfile
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from urllib import error as url_error
from urllib import request as url_request

from zalo_macos import prepare_zalo_macos


def _configure_console_encoding() -> None:
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if callable(reconfigure):
            try:
                reconfigure(encoding="utf-8", errors="backslashreplace")
            except (OSError, ValueError):
                pass


def _safe_print(message: object) -> None:
    stream = sys.stdout
    if stream is None:
        return
    text = str(message)
    try:
        stream.write(text + "\n")
        stream.flush()
    except UnicodeEncodeError:
        try:
            stream.write(text.encode("ascii", "backslashreplace").decode("ascii") + "\n")
            stream.flush()
        except (AttributeError, OSError, UnicodeError):
            pass
    except (AttributeError, OSError):
        pass


def _timed_call(label: str, callback, *args, **kwargs):
    started = time.perf_counter()
    try:
        return callback(*args, **kwargs)
    finally:
        _safe_print(f"[timing] {label}: {time.perf_counter() - started:.2f}s")


_configure_console_encoding()

HOST = "127.0.0.1"
PORT = int(os.environ.get("STEM_ZALO_TOOL_PORT", "17381"))
MAX_BODY = 1_000_000
MAX_IMAGE_BYTES = 15 * 1024 * 1024
MAX_IMAGES_PER_DRAFT = 10
TOOL_ORIGINS = {f"http://127.0.0.1:{PORT}", f"http://localhost:{PORT}"}
DEFAULT_ORIGINS = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://stem-manager-school.vercel.app",
} | TOOL_ORIGINS
CONFIGURED_ORIGINS = {
    origin.strip().rstrip("/")
    for origin in os.environ.get("STEM_ZALO_TOOL_ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
}
# Keep local development origins enabled while allowing extra origins for a
# custom Vite port or a deployed website configured by the operator.
ALLOWED_ORIGINS = DEFAULT_ORIGINS | CONFIGURED_ORIGINS
if os.environ.get("LOCALAPPDATA"):
    DATA_DIR = Path(os.environ["LOCALAPPDATA"]) / "STEMManagerZaloTool"
elif sys.platform == "darwin":
    DATA_DIR = Path.home() / "Library" / "Application Support" / "STEMManagerZaloTool"
else:
    DATA_DIR = Path.home() / ".stem-manager-zalo-tool"
GROUPS_FILE = DATA_DIR / "school-groups.json"
DRAFTS_FILE = DATA_DIR / "drafts.json"
IMAGE_CACHE_DIR = DATA_DIR / "image-cache"
IMAGE_CACHE_TTL_SECONDS = 24 * 60 * 60
MAX_DRAFTS = 100

drafts_lock = threading.RLock()
groups_lock = threading.Lock()
zalo_automation_lock = threading.Lock()
image_cache_jobs_lock = threading.Lock()
image_cache_jobs: dict[str, Future] = {}
image_prefetch_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="zalo-image-prefetch")
pending_group_selections: dict[str, dict] = {}
pending_group_selections_lock = threading.Lock()
GROUP_SELECTION_TTL_SECONDS = 15 * 60


def load_drafts() -> dict[str, dict]:
    try:
        value = json.loads(DRAFTS_FILE.read_text(encoding="utf-8"))
        if not isinstance(value, dict):
            return {}
        return {
            str(draft_id): draft
            for draft_id, draft in list(value.items())[-MAX_DRAFTS:]
            if isinstance(draft, dict)
        }
    except FileNotFoundError:
        return {}
    except (OSError, json.JSONDecodeError) as error:
        _safe_print(f"Không đọc được các bản nháp đã lưu: {error}")
        return {}


def save_drafts(items: dict[str, dict]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    temporary_file = DRAFTS_FILE.with_suffix(".tmp")
    temporary_file.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary_file.replace(DRAFTS_FILE)


drafts: dict[str, dict] = load_drafts()


if os.name == "nt":
    from ctypes import wintypes

    _ENUM_WINDOWS_PROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)


    def _windows_user32():
        user32 = ctypes.windll.user32
        user32.EnumWindows.argtypes = [_ENUM_WINDOWS_PROC, wintypes.LPARAM]
        user32.EnumWindows.restype = wintypes.BOOL
        user32.IsWindowVisible.argtypes = [wintypes.HWND]
        user32.IsWindowVisible.restype = wintypes.BOOL
        user32.GetWindowTextLengthW.argtypes = [wintypes.HWND]
        user32.GetWindowTextLengthW.restype = ctypes.c_int
        user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
        user32.GetWindowTextW.restype = ctypes.c_int
        user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
        user32.GetWindowThreadProcessId.restype = wintypes.DWORD
        user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
        user32.GetWindowRect.restype = wintypes.BOOL
        user32.SendInput.argtypes = [wintypes.UINT, ctypes.c_void_p, ctypes.c_int]
        user32.SendInput.restype = wintypes.UINT
        user32.GetClientRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
        user32.GetClientRect.restype = wintypes.BOOL
        user32.ClientToScreen.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)]
        user32.ClientToScreen.restype = wintypes.BOOL
        user32.SetCursorPos.argtypes = [ctypes.c_int, ctypes.c_int]
        user32.SetCursorPos.restype = wintypes.BOOL
        user32.mouse_event.argtypes = [wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, ctypes.c_size_t]
        user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
        user32.IsIconic.argtypes = [wintypes.HWND]
        user32.IsIconic.restype = wintypes.BOOL
        user32.SetForegroundWindow.argtypes = [wintypes.HWND]
        user32.SetForegroundWindow.restype = wintypes.BOOL
        user32.GetForegroundWindow.restype = wintypes.HWND
        user32.BringWindowToTop.argtypes = [wintypes.HWND]
        user32.BringWindowToTop.restype = wintypes.BOOL
        user32.SetActiveWindow.argtypes = [wintypes.HWND]
        user32.SetActiveWindow.restype = wintypes.HWND
        user32.SetFocus.argtypes = [wintypes.HWND]
        user32.SetFocus.restype = wintypes.HWND
        user32.AttachThreadInput.argtypes = [wintypes.DWORD, wintypes.DWORD, wintypes.BOOL]
        user32.AttachThreadInput.restype = wintypes.BOOL
        return user32


    def _find_zalo_window():
        if os.name != "nt":
            raise RuntimeError("Tự điền vào Zalo Desktop hiện chỉ hỗ trợ Windows.")
        user32 = _windows_user32()
        kernel32 = ctypes.windll.kernel32
        kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        kernel32.OpenProcess.restype = wintypes.HANDLE
        kernel32.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
        kernel32.QueryFullProcessImageNameW.restype = wintypes.BOOL
        kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
        kernel32.CloseHandle.restype = wintypes.BOOL
        candidates = []

        @_ENUM_WINDOWS_PROC
        def visit(hwnd, _lparam):
            if not user32.IsWindowVisible(hwnd):
                return True
            title_length = user32.GetWindowTextLengthW(hwnd)
            if title_length <= 0:
                return True
            title = ctypes.create_unicode_buffer(title_length + 1)
            user32.GetWindowTextW(hwnd, title, len(title))
            if "zalo" not in title.value.lower():
                return True
            process_id = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(process_id))
            process = kernel32.OpenProcess(0x1000, False, process_id.value)  # PROCESS_QUERY_LIMITED_INFORMATION
            if not process:
                return True
            try:
                image = ctypes.create_unicode_buffer(1024)
                image_size = wintypes.DWORD(len(image))
                if kernel32.QueryFullProcessImageNameW(process, 0, image, ctypes.byref(image_size)):
                    if Path(image.value).name.lower() == "zalo.exe":
                        bounds = wintypes.RECT()
                        if user32.GetWindowRect(hwnd, ctypes.byref(bounds)):
                            width = max(0, bounds.right - bounds.left)
                            height = max(0, bounds.bottom - bounds.top)
                            large_window = width >= 600 and height >= 400
                            priority = 2 if large_window and not user32.IsIconic(hwnd) else 1 if user32.IsIconic(hwnd) else 0
                            candidates.append(((priority, width * height), hwnd))
            finally:
                kernel32.CloseHandle(process)
            return True

        user32.EnumWindows(visit, 0)
        if not candidates:
            raise RuntimeError("Không tìm thấy cửa sổ Zalo Desktop đang mở. Hãy mở Zalo và đăng nhập trước.")
        return max(candidates, key=lambda candidate: candidate[0])[1]


    class _KeyboardInput(ctypes.Structure):
        _fields_ = [
            ("virtual_key", wintypes.WORD),
            ("scan_code", wintypes.WORD),
            ("flags", wintypes.DWORD),
            ("time", wintypes.DWORD),
            ("extra", ctypes.c_size_t),  # ULONG_PTR
        ]


    class _MouseInput(ctypes.Structure):
        _fields_ = [
            ("dx", wintypes.LONG),
            ("dy", wintypes.LONG),
            ("mouse_data", wintypes.DWORD),
            ("flags", wintypes.DWORD),
            ("time", wintypes.DWORD),
            ("extra", ctypes.c_size_t),  # ULONG_PTR
        ]


    class _HardwareInput(ctypes.Structure):
        _fields_ = [
            ("message", wintypes.DWORD),
            ("param_l", wintypes.WORD),
            ("param_h", wintypes.WORD),
        ]


    class _InputUnion(ctypes.Union):
        # INPUT contains a union. MOUSEINPUT is larger than KEYBDINPUT on 64-bit
        # Windows, so omitting it gives SendInput the wrong cbSize and Windows
        # rejects every keyboard event.
        _fields_ = [
            ("mouse", _MouseInput),
            ("keyboard", _KeyboardInput),
            ("hardware", _HardwareInput),
        ]


    class _Input(ctypes.Structure):
        _fields_ = [("kind", wintypes.DWORD), ("payload", _InputUnion)]


    def _keyboard_event(virtual_key=0, scan_code=0, flags=0):
        keyboard = _KeyboardInput(virtual_key, scan_code, flags, 0, 0)
        return _Input(1, _InputUnion(keyboard=keyboard))


    def _ensure_zalo_foreground(hwnd):
        if _windows_user32().GetForegroundWindow() != hwnd:
            raise RuntimeError("Zalo chưa ở phía trước; tool đã dừng để không nhập nội dung vào ứng dụng khác. Hãy thử lại khi Zalo đang mở.")


    def _activate_zalo_window(hwnd):
        user32 = _windows_user32()
        kernel32 = ctypes.windll.kernel32
        kernel32.GetCurrentThreadId.restype = wintypes.DWORD

        if user32.IsIconic(hwnd):
            user32.ShowWindow(hwnd, 9)  # SW_RESTORE; preserve the user's normal window size.
        foreground = user32.GetForegroundWindow()
        current_thread = kernel32.GetCurrentThreadId()
        target_thread = user32.GetWindowThreadProcessId(hwnd, None)
        foreground_thread = user32.GetWindowThreadProcessId(foreground, None) if foreground else 0

        attached_threads = []
        for thread_id in {foreground_thread, target_thread}:
            if thread_id and thread_id != current_thread:
                if user32.AttachThreadInput(current_thread, thread_id, True):
                    attached_threads.append(thread_id)
        try:
            user32.BringWindowToTop(hwnd)
            user32.SetForegroundWindow(hwnd)
            user32.SetActiveWindow(hwnd)
            user32.SetFocus(hwnd)
        finally:
            for thread_id in reversed(attached_threads):
                user32.AttachThreadInput(current_thread, thread_id, False)

        # Do not click screen coordinates or type unless Windows actually activated Zalo.
        for _ in range(10):
            if user32.GetForegroundWindow() == hwnd:
                return
            time.sleep(0.1)
        raise RuntimeError("Windows chưa đưa Zalo lên trước. Tool đã dừng an toàn, chưa nhập nội dung vào ứng dụng khác; hãy đưa Zalo lên trước rồi thử lại.")


    def _send_inputs(events, target_hwnd=None):
        if not events:
            return
        if target_hwnd:
            _ensure_zalo_foreground(target_hwnd)
        user32 = _windows_user32()
        batch = (_Input * len(events))(*events)
        sent = user32.SendInput(len(events), batch, ctypes.sizeof(_Input))
        if sent != len(events):
            raise RuntimeError("Windows từ chối thao tác bàn phím. Hãy mở Zalo phía trước và đảm bảo Zalo không chạy quyền quản trị cao hơn tool.")


    def _press_combo(*keys, target_hwnd=None):
        events = [_keyboard_event(key) for key in keys]
        events.extend(_keyboard_event(key, flags=0x0002) for key in reversed(keys))
        _send_inputs(events, target_hwnd)


    def _html_clipboard_payload(text: str) -> bytes:
        is_teachers_day_event = "ngày nhà giáo việt nam" in text.lower()
        in_notes = False
        lines = []
        for line in text.split("\n"):
            if re.match(r"^\*?\s*lưu ý:", line.strip(), re.IGNORECASE):
                in_notes = True
            elif not line.strip():
                in_notes = False
            escaped = html.escape(line, quote=True) or "&nbsp;"
            formatted = escaped
            if is_teachers_day_event:
                if line == "🔔 BÁO BÀI MÔN STEM 🔔":
                    formatted = "🔔 <strong>BÁO BÀI MÔN STEM</strong> 🔔"
                else:
                    week_header = re.match(r"^(📋 )(Tuần .+)( 📋)$", line)
                    if week_header:
                        formatted = f"{week_header.group(1)}<strong>{html.escape(week_header.group(2), quote=True)}</strong>{week_header.group(3)}"
                    formatted = re.sub(
                        r"Ngày Nhà giáo Việt Nam 20/11",
                        lambda match: f"<strong>{match.group(0)}</strong>",
                        formatted,
                        flags=re.IGNORECASE,
                    )
                    if line == "Các khối lớp":
                        formatted = "<strong>Các khối lớp</strong>"
                    if line.startswith("💐 "):
                        formatted = f"💐 <strong>{html.escape(line[2:].lstrip(), quote=True)}</strong>"
            lines.append(f'<em style="color:#b91c1c;font-style:italic">{formatted}</em>' if in_notes else formatted)
        fragment = '<div style="font-family:Arial,sans-serif;white-space:pre-wrap">' + "<br>".join(lines) + "</div>"
        prefix = b"<html><body><!--StartFragment-->"
        suffix = b"<!--EndFragment--></body></html>"
        fragment_bytes = fragment.encode("utf-8")
        header_template = (
            "Version:1.0\r\n"
            "StartHTML:{:010d}\r\n"
            "EndHTML:{:010d}\r\n"
            "StartFragment:{:010d}\r\n"
            "EndFragment:{:010d}\r\n"
        )
        header_length = len(header_template.format(0, 0, 0, 0).encode("ascii"))
        start_html = header_length
        start_fragment = start_html + len(prefix)
        end_fragment = start_fragment + len(fragment_bytes)
        end_html = end_fragment + len(suffix)
        header = header_template.format(start_html, end_html, start_fragment, end_fragment).encode("ascii")
        return header + prefix + fragment_bytes + suffix


    def _paste_unicode(text: str, target_hwnd=None) -> None:
        """Put Unicode text and rich HTML on the clipboard, then paste into the focused app."""
        if target_hwnd:
            _ensure_zalo_foreground(target_hwnd)

        user32 = ctypes.windll.user32
        kernel32 = ctypes.windll.kernel32
        user32.OpenClipboard.argtypes = [wintypes.HWND]
        user32.OpenClipboard.restype = wintypes.BOOL
        user32.EmptyClipboard.restype = wintypes.BOOL
        user32.SetClipboardData.argtypes = [wintypes.UINT, ctypes.c_void_p]
        user32.SetClipboardData.restype = ctypes.c_void_p
        user32.RegisterClipboardFormatW.argtypes = [wintypes.LPCWSTR]
        user32.RegisterClipboardFormatW.restype = wintypes.UINT
        user32.CloseClipboard.restype = wintypes.BOOL
        kernel32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
        kernel32.GlobalAlloc.restype = ctypes.c_void_p
        kernel32.GlobalLock.argtypes = [ctypes.c_void_p]
        kernel32.GlobalLock.restype = ctypes.c_void_p
        kernel32.GlobalUnlock.argtypes = [ctypes.c_void_p]
        kernel32.GlobalUnlock.restype = wintypes.BOOL
        kernel32.GlobalFree.argtypes = [ctypes.c_void_p]
        kernel32.GlobalFree.restype = ctypes.c_void_p

        text_payload = text.encode("utf-16-le") + b"\x00\x00"
        html_payload = _html_clipboard_payload(text)
        text_memory = kernel32.GlobalAlloc(0x0002, len(text_payload))  # GMEM_MOVEABLE
        html_memory = kernel32.GlobalAlloc(0x0002, len(html_payload))
        if not text_memory or not html_memory:
            if text_memory:
                kernel32.GlobalFree(text_memory)
            if html_memory:
                kernel32.GlobalFree(html_memory)
            raise RuntimeError("Không tạo được nội dung clipboard để dán vào Zalo.")

        opened = False
        try:
            for memory, payload in ((text_memory, text_payload), (html_memory, html_payload)):
                pointer = kernel32.GlobalLock(memory)
                if not pointer:
                    raise RuntimeError("Không khóa được vùng nhớ clipboard.")
                try:
                    ctypes.memmove(pointer, payload, len(payload))
                finally:
                    kernel32.GlobalUnlock(memory)

            for _ in range(20):
                if user32.OpenClipboard(None):
                    opened = True
                    break
                time.sleep(0.05)
            if not opened:
                raise RuntimeError("Clipboard đang được ứng dụng khác sử dụng. Hãy thử lại.")
            if not user32.EmptyClipboard():
                raise RuntimeError("Không thể cập nhật clipboard.")
            if not user32.SetClipboardData(13, text_memory):  # CF_UNICODETEXT fallback
                raise RuntimeError("Không thể đưa nội dung thông báo vào clipboard.")
            text_memory = None  # Windows owns the HGLOBAL after SetClipboardData succeeds.
            html_format = user32.RegisterClipboardFormatW("HTML Format")
            if html_format and user32.SetClipboardData(html_format, html_memory):
                html_memory = None  # Windows owns this HGLOBAL too.
        finally:
            if opened:
                user32.CloseClipboard()
            if text_memory:
                kernel32.GlobalFree(text_memory)
            if html_memory:
                kernel32.GlobalFree(html_memory)

        if target_hwnd:
            _ensure_zalo_foreground(target_hwnd)
        _press_combo(0x11, 0x56, target_hwnd=target_hwnd)  # Ctrl+V; never press Enter here.



def _is_google_image_host(host: str | None) -> bool:
    host = (host or "").lower().rstrip(".")
    return (
        host in {"drive.google.com", "drive.usercontent.google.com", "googleusercontent.com"}
        or host.endswith(".googleusercontent.com")
    )


class _GoogleImageRedirectHandler(url_request.HTTPRedirectHandler):
    def redirect_request(self, request, file_pointer, code, message, headers, new_url):
        parsed = urlparse(new_url)
        if parsed.scheme != "https" or not _is_google_image_host(parsed.hostname):
            raise url_error.URLError("Link ảnh chuyển hướng tới máy chủ không được hỗ trợ.")
        return super().redirect_request(request, file_pointer, code, message, headers, new_url)


def _drive_image_candidates(raw_url: str) -> list[str]:
    parsed = urlparse(raw_url.strip())
    if parsed.scheme != "https" or not _is_google_image_host(parsed.hostname):
        raise ValueError("Chỉ hỗ trợ link ảnh Google Drive công khai qua HTTPS.")

    candidates = []
    if parsed.hostname and parsed.hostname.lower() == "drive.google.com":
        file_id = parsed.path.split("/file/d/")[-1].split("/")[0] if "/file/d/" in parsed.path else ""
        file_id = file_id or parse_qs(parsed.query).get("id", [""])[0]
        if file_id:
            from urllib.parse import quote
            encoded_id = quote(file_id, safe="")
            candidates.extend([
                f"https://drive.google.com/thumbnail?id={encoded_id}&sz=w1600",
                f"https://drive.google.com/uc?export=view&id={encoded_id}",
            ])
    candidates.append(raw_url.strip())
    return list(dict.fromkeys(candidates))


def _image_file_extension(content: bytes) -> str:
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if content.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if content.startswith((b"GIF87a", b"GIF89a")):
        return ".gif"
    if content.startswith(b"BM"):
        return ".bmp"
    if content.startswith((b"II*\x00", b"MM\x00*")):
        return ".tiff"
    raise ValueError("Link không trả về ảnh PNG, JPEG, GIF, BMP hoặc TIFF hợp lệ.")


def _download_drive_image(raw_url: str, destination: Path) -> Path:
    opener = url_request.build_opener(_GoogleImageRedirectHandler())
    last_error: Exception | None = None
    for candidate in _drive_image_candidates(raw_url):
        try:
            request = url_request.Request(candidate, headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            })
            with opener.open(request, timeout=12) as response:
                if not _is_google_image_host(urlparse(response.geturl()).hostname):
                    raise ValueError("Link ảnh chuyển tới máy chủ không được hỗ trợ.")
                content_length = response.headers.get("Content-Length")
                if content_length and int(content_length) > MAX_IMAGE_BYTES:
                    raise ValueError("Ảnh vượt quá giới hạn 15 MB.")
                content = response.read(MAX_IMAGE_BYTES + 1)
            if len(content) > MAX_IMAGE_BYTES:
                raise ValueError("Ảnh vượt quá giới hạn 15 MB.")
            extension = _image_file_extension(content)
            image_path = destination.with_suffix(extension)
            image_path.write_bytes(content)
            return image_path
        except Exception as error:
            last_error = error
    raise RuntimeError(str(last_error or "Không tải được ảnh từ Google Drive."))


def _download_draft_images(draft: dict, directory: Path) -> tuple[list[tuple[Path, str]], list[str], int]:
    directory.mkdir(parents=True, exist_ok=True)
    downloaded: list[tuple[Path, str]] = []
    failures: list[str] = []
    seen_urls: set[str] = set()
    jobs: list[tuple[str, str, Path]] = []
    total_links = 0

    lesson_items = draft.get("lessons")
    if not isinstance(lesson_items, list):
        lesson_items = []
    for item in lesson_items:
        if not isinstance(item, dict):
            continue
        raw_url = str(item.get("driveImageUrl") or "").strip()
        if not raw_url or raw_url in seen_urls:
            continue
        seen_urls.add(raw_url)
        total_links += 1
        label = f"Khối {item.get('grade', '?')}: {item.get('title', 'bài học')}"
        if total_links > MAX_IMAGES_PER_DRAFT:
            failures.append(f"{label}: vượt quá giới hạn {MAX_IMAGES_PER_DRAFT} ảnh mỗi bản nháp.")
            continue
        url_key = hashlib.sha256(raw_url.encode("utf-8")).hexdigest()[:16]
        jobs.append((raw_url, label, directory / f"lesson-{total_links}-{url_key}"))

    def download_one(job: tuple[str, str, Path]) -> tuple[Path | None, str, str | None]:
        raw_url, label, destination = job
        try:
            cached = next(directory.glob(destination.name + ".*"), None)
            if cached:
                try:
                    if cached.is_file() and 0 < cached.stat().st_size <= MAX_IMAGE_BYTES:
                        with cached.open("rb") as image_file:
                            _image_file_extension(image_file.read(16))
                        return cached, label, None
                except (OSError, ValueError):
                    pass
                cached.unlink(missing_ok=True)
            return _download_drive_image(raw_url, destination), label, None
        except Exception as error:
            return None, label, str(error)

    if jobs:
        with ThreadPoolExecutor(max_workers=min(4, len(jobs)), thread_name_prefix="zalo-image") as pool:
            results = list(pool.map(download_one, jobs))
    else:
        results = []

    total_bytes = 0
    for image_path, label, error in results:
        if error:
            failures.append(f"{label}: {error}")
            continue
        if image_path is None:
            failures.append(f"{label}: không nhận được ảnh.")
            continue
        image_size = image_path.stat().st_size
        if total_bytes + image_size > 50 * 1024 * 1024:
            image_path.unlink(missing_ok=True)
            failures.append(f"{label}: tổng dung lượng ảnh vượt quá 50 MB.")
            continue
        total_bytes += image_size
        downloaded.append((image_path, label))
    return downloaded, failures, total_links


def _image_cache_directory(draft_id: str) -> Path:
    safe_id = re.sub(r"[^A-Za-z0-9_-]", "_", draft_id)
    return IMAGE_CACHE_DIR / safe_id


def _prepare_draft_images(draft_id: str, draft: dict) -> tuple[list[tuple[Path, str]], list[str], int]:
    """Prefetch once per draft and keep files available through manual group confirmation."""
    directory = _image_cache_directory(draft_id)
    with image_cache_jobs_lock:
        future = image_cache_jobs.get(draft_id)
        if future is None:
            future = image_prefetch_pool.submit(_download_draft_images, draft, directory)
            image_cache_jobs[draft_id] = future
    try:
        return future.result()
    finally:
        with image_cache_jobs_lock:
            if image_cache_jobs.get(draft_id) is future:
                image_cache_jobs.pop(draft_id, None)


def _schedule_draft_image_prefetch(draft_id: str, draft: dict) -> None:
    if not isinstance(draft.get("lessons"), list):
        return
    if not any(isinstance(item, dict) and str(item.get("driveImageUrl") or "").strip() for item in draft["lessons"]):
        return
    with image_cache_jobs_lock:
        future = image_cache_jobs.get(draft_id)
        if future is None:
            image_cache_jobs[draft_id] = image_prefetch_pool.submit(
                _download_draft_images, draft, _image_cache_directory(draft_id)
            )


def _remove_image_cache(draft_id: str) -> None:
    with image_cache_jobs_lock:
        future = image_cache_jobs.pop(draft_id, None)
    directory = _image_cache_directory(draft_id)
    if future is not None and not future.done() and not future.cancel():
        future.add_done_callback(lambda _finished: shutil.rmtree(directory, ignore_errors=True))
    try:
        shutil.rmtree(directory, ignore_errors=True)
    except OSError:
        pass


def _prune_image_cache() -> None:
    if not IMAGE_CACHE_DIR.is_dir():
        return
    retained = {_image_cache_directory(draft_id).name for draft_id in drafts}
    now = time.time()
    try:
        for child in IMAGE_CACHE_DIR.iterdir():
            if not child.is_dir():
                continue
            expired = now - child.stat().st_mtime > IMAGE_CACHE_TTL_SECONDS
            if child.name not in retained or expired:
                shutil.rmtree(child, ignore_errors=True)
    except OSError as error:
        _safe_print(f"Không dọn được cache ảnh cũ: {error}")


def _copy_image_to_windows_clipboard(image_path: Path) -> None:
    powershell = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"
    if not powershell.is_file():
        raise RuntimeError("Không tìm thấy Windows PowerShell để sao chép ảnh.")

    encoded_path = base64.b64encode(str(image_path).encode("utf-8")).decode("ascii")
    script = f"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
$imagePath = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('{encoded_path}'))
$image = [System.Drawing.Image]::FromFile($imagePath)
try {{ [System.Windows.Forms.Clipboard]::SetDataObject($image, $true, 5, 50) }}
finally {{ $image.Dispose() }}
"""
    encoded_script = base64.b64encode(script.encode("utf-16-le")).decode("ascii")
    try:
        result = subprocess.run(
            [str(powershell), "-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", encoded_script],
            capture_output=True,
            text=True,
            timeout=20,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except subprocess.TimeoutExpired as error:
        raise RuntimeError("Hết thời gian chuẩn bị ảnh trên clipboard.") from error
    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip().splitlines()
        raise RuntimeError(f"Không đưa được ảnh vào clipboard{': ' + detail[-1] if detail else '.'}")


def _click_zalo_search(hwnd):
    user32 = _windows_user32()
    _ensure_zalo_foreground(hwnd)
    client = wintypes.RECT()
    if not user32.GetClientRect(hwnd, ctypes.byref(client)):
        raise RuntimeError("Không đọc được kích thước cửa sổ Zalo.")
    width, height = client.right - client.left, client.bottom - client.top
    if width < 600 or height < 400:
        raise RuntimeError("Cửa sổ Zalo quá nhỏ. Phóng to cửa sổ rồi thử lại.")

    point = wintypes.POINT(int(width * 0.17), int(height * 0.075))
    if not user32.ClientToScreen(hwnd, ctypes.byref(point)):
        raise RuntimeError("Không xác định được vị trí ô tìm kiếm Zalo.")
    if not user32.SetCursorPos(point.x, point.y):
        raise RuntimeError("Không thể đưa con trỏ vào ô tìm kiếm Zalo.")
    user32.mouse_event(0x0002, 0, 0, 0, 0)
    user32.mouse_event(0x0004, 0, 0, 0, 0)


def _run_zalo_uia_script(script: str, timeout: float = 8) -> dict:
    """Run a Windows UI Automation query from a temp script, avoiding command-line limits."""
    powershell = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"
    if not powershell.is_file():
        return {"state": "unavailable", "detail": "Không tìm thấy Windows PowerShell để đọc giao diện Zalo."}
    script_path = None
    try:
        # Windows limits the full CreateProcess command line to 32,767 characters.
        # Base64-encoding a growing UIA script can exceed that limit (WinError 206).
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8-sig",
            suffix=".ps1",
            prefix="stem-zalo-uia-",
            delete=False,
        ) as script_file:
            script_file.write(script)
            script_path = Path(script_file.name)
        result = subprocess.run(
            [str(powershell), "-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-File", str(script_path)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except subprocess.TimeoutExpired:
        return {"state": "unavailable", "detail": "Đọc danh sách nhóm trong Zalo quá thời gian."}
    except OSError as error:
        return {"state": "unavailable", "detail": f"Không khởi chạy được thao tác kiểm tra Zalo: {error}"}
    finally:
        if script_path is not None:
            try:
                script_path.unlink(missing_ok=True)
            except OSError:
                pass
    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip().splitlines()
        return {"state": "unavailable", "detail": detail[-1] if detail else "Windows không đọc được danh sách nhóm Zalo."}
    try:
        return json.loads(result.stdout.strip().splitlines()[-1])
    except (IndexError, json.JSONDecodeError):
        return {"state": "unavailable", "detail": "Zalo không trả về dữ liệu giao diện có thể kiểm tra."}


def _open_exact_zalo_search_result(hwnd, group_name: str) -> dict:
    """Open only one exact, actionable group result exposed by Zalo's UIA tree."""
    target = base64.b64encode(group_name.encode("utf-8")).decode("ascii")
    script = f"""
$ErrorActionPreference = 'Stop'
try {{
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    $targetRaw = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('{target}'))
    $normalizeText = {{ param($value) if ($null -eq $value) {{ return '' }}; return ([string]$value).Normalize([Text.NormalizationForm]::FormC).Replace([char]0x00A0, ' ').Trim() }}
    $target = & $normalizeText $targetRaw
    $nameTargets = @($targetRaw, $target, $target.Normalize([Text.NormalizationForm]::FormD)) | Select-Object -Unique
    $window = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]{int(hwnd)})
    if ($null -eq $window) {{ throw 'Không truy cập được cửa sổ Zalo.' }}
    $root = $window.Current.BoundingRectangle
    $previousSignature = $null
    $stableReads = 0
    $unique = @()
    for ($attempt = 0; $attempt -lt 4; $attempt++) {{
        $elements = @()
        foreach ($nameTarget in $nameTargets) {{
            $condition = New-Object System.Windows.Automation.PropertyCondition(
                [System.Windows.Automation.AutomationElement]::NameProperty, $nameTarget)
            $elements += $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)
        }}
        $candidates = @()
        foreach ($element in $elements) {{
            try {{
                $current = $element.Current
                if ($current.IsOffscreen) {{ continue }}
                if ((& $normalizeText $current.Name) -cne $target) {{ continue }}
                $rect = $current.BoundingRectangle
                if ($rect.IsEmpty -or $rect.Width -lt 12 -or $rect.Height -lt 12) {{ continue }}
                $centerX = $rect.X + ($rect.Width / 2)
                $centerY = $rect.Y + ($rect.Height / 2)
                if ($centerX -gt ($root.X + $root.Width * 0.55) -or $centerY -lt ($root.Y + $root.Height * 0.18) -or $centerY -gt ($root.Y + $root.Height * 0.92)) {{ continue }}
                $invoke = $null
                $canInvoke = $element.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$invoke)
                $selection = $null
                $canSelect = $element.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$selection)
                if (-not $canInvoke -and -not $canSelect) {{
                    # Some Zalo versions expose the exact title as a Text element
                    # without an Invoke/SelectionItem pattern; its bounds are still safe to click.
                    $candidates += [pscustomobject]@{{ Element = $null; Invoke = $null; CanInvoke = $false; X = [double]$rect.X; Y = [double]$rect.Y; Width = [double]$rect.Width; Height = [double]$rect.Height }}
                }} else {{
                    $candidates += [pscustomobject]@{{ Element = $element; Invoke = $invoke; CanInvoke = $canInvoke; X = [double]$rect.X; Y = [double]$rect.Y; Width = [double]$rect.Width; Height = [double]$rect.Height }}
                }}
            }} catch {{ }}
        }}
        $unique = @()
        foreach ($candidate in ($candidates | Sort-Object @{{ Expression = {{ $_.Width * $_.Height }}; Descending = $true }})) {{
            $sameRow = $false
            foreach ($existing in $unique) {{
                $overlapX = [Math]::Max(0, [Math]::Min($candidate.X + $candidate.Width, $existing.X + $existing.Width) - [Math]::Max($candidate.X, $existing.X))
                $overlapY = [Math]::Max(0, [Math]::Min($candidate.Y + $candidate.Height, $existing.Y + $existing.Height) - [Math]::Max($candidate.Y, $existing.Y))
                $smallerArea = [Math]::Min($candidate.Width * $candidate.Height, $existing.Width * $existing.Height)
                if ($smallerArea -gt 0 -and ($overlapX * $overlapY / $smallerArea) -ge 0.8) {{ $sameRow = $true; break }}
            }}
            if (-not $sameRow) {{ $unique += $candidate }}
        }}
        if ($unique.Count -eq 0) {{
            # Some Zalo builds expose the whole search panel as one Document rather than separate row controls.
            $documents = @()
            foreach ($controlType in @([System.Windows.Automation.ControlType]::Document, [System.Windows.Automation.ControlType]::Text)) {{
                $textCondition = New-Object System.Windows.Automation.PropertyCondition(
                    [System.Windows.Automation.AutomationElement]::ControlTypeProperty, $controlType)
                $documents += $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $textCondition)
            }}
            $textCandidates = @()
            $searchTargets = @($targetRaw, $target, $target.Normalize([Text.NormalizationForm]::FormD)) | Select-Object -Unique
            foreach ($document in $documents) {{
                try {{
                    $textPattern = $null
                    if (-not $document.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern, [ref]$textPattern)) {{ continue }}
                    foreach ($searchTarget in $searchTargets) {{
                        $searchRange = $textPattern.DocumentRange.Clone()
                        for ($textAttempt = 0; $textAttempt -lt 30; $textAttempt++) {{
                            $found = $searchRange.FindText($searchTarget, $false, $false)
                            if ($null -eq $found) {{ break }}
                            $beforeRange = $textPattern.DocumentRange.Clone()
                            $beforeRange.MoveEndpointByRange([System.Windows.Automation.TextPatternRangeEndpoint]::End, $found, [System.Windows.Automation.TextPatternRangeEndpoint]::Start)
                            $afterRange = $textPattern.DocumentRange.Clone()
                            $afterRange.MoveEndpointByRange([System.Windows.Automation.TextPatternRangeEndpoint]::Start, $found, [System.Windows.Automation.TextPatternRangeEndpoint]::End)
                            $linePrefix = [regex]::Split($beforeRange.GetText(-1), '[\r\n]')[-1]
                            $lineSuffix = [regex]::Split($afterRange.GetText(-1), '[\r\n]')[0]
                            $lineText = & $normalizeText ($linePrefix + $searchTarget + $lineSuffix)
                            if ($lineText -ceq $target) {{
                                $rectangles = $found.GetBoundingRectangles()
                                for ($rectIndex = 0; $rectIndex + 3 -lt $rectangles.Length; $rectIndex += 4) {{
                                    $x = [double]$rectangles[$rectIndex]
                                    $y = [double]$rectangles[$rectIndex + 1]
                                    $width = [double]$rectangles[$rectIndex + 2]
                                    $height = [double]$rectangles[$rectIndex + 3]
                                    $centerX = $x + ($width / 2)
                                    $centerY = $y + ($height / 2)
                                    # Ignore the search query at the top and matches in the open conversation pane.
                                    if ($width -lt 12 -or $height -lt 8 -or $centerX -gt ($root.X + $root.Width * 0.55) -or $centerY -lt ($root.Y + $root.Height * 0.18) -or $centerY -gt ($root.Y + $root.Height * 0.92)) {{ continue }}
                                    $textCandidates += [pscustomobject]@{{ Element = $null; Invoke = $null; CanInvoke = $false; X = $x; Y = $y; Width = $width; Height = $height }}
                                }}
                            }}
                            $searchRange.MoveEndpointByRange([System.Windows.Automation.TextPatternRangeEndpoint]::Start, $found, [System.Windows.Automation.TextPatternRangeEndpoint]::End)
                        }}
                    }}
                }} catch {{ }}
            }}
            $unique = @()
            foreach ($candidate in $textCandidates) {{
                $sameRow = $false
                foreach ($existing in $unique) {{
                    $overlapX = [Math]::Max(0, [Math]::Min($candidate.X + $candidate.Width, $existing.X + $existing.Width) - [Math]::Max($candidate.X, $existing.X))
                    $overlapY = [Math]::Max(0, [Math]::Min($candidate.Y + $candidate.Height, $existing.Y + $existing.Height) - [Math]::Max($candidate.Y, $existing.Y))
                    $smallerArea = [Math]::Min($candidate.Width * $candidate.Height, $existing.Width * $existing.Height)
                    if ($smallerArea -gt 0 -and ($overlapX * $overlapY / $smallerArea) -ge 0.8) {{ $sameRow = $true; break }}
                }}
                if (-not $sameRow) {{ $unique += $candidate }}
            }}
        }}
        $signature = (@($unique | Sort-Object Y,X | ForEach-Object {{ '{{0:F0}},{{1:F0}},{{2:F0}},{{3:F0}}' -f $_.X,$_.Y,$_.Width,$_.Height }}) -join ';')
        if ($signature -and $signature -eq $previousSignature) {{ $stableReads++ }} else {{ $stableReads = 1 }}
        $previousSignature = $signature
        if ($stableReads -ge 2) {{ break }}
        Start-Sleep -Milliseconds 250
    }}
    $singleCandidateFallback = $false
    if ($unique.Count -eq 0) {{
        # Some Zalo builds expose a result row but omit its accessible name.
        # Only use this fallback when UI Automation exposes exactly one visible row;
        # Python will still verify the opened chat title before pasting anything.
        $rowCandidates = @()
        foreach ($controlType in @(
            [System.Windows.Automation.ControlType]::ListItem,
            [System.Windows.Automation.ControlType]::DataItem,
            [System.Windows.Automation.ControlType]::TreeItem
        )) {{
            $rowCondition = New-Object System.Windows.Automation.PropertyCondition(
                [System.Windows.Automation.AutomationElement]::ControlTypeProperty, $controlType)
            $rows = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $rowCondition)
            foreach ($row in $rows) {{
                try {{
                    $current = $row.Current
                    if ($current.IsOffscreen) {{ continue }}
                    $rect = $current.BoundingRectangle
                    if ($rect.IsEmpty -or $rect.Width -lt 120 -or $rect.Height -lt 24) {{ continue }}
                    $centerX = $rect.X + ($rect.Width / 2)
                    $centerY = $rect.Y + ($rect.Height / 2)
                    if ($centerX -gt ($root.X + $root.Width * 0.55) -or $centerY -lt ($root.Y + $root.Height * 0.24) -or $centerY -gt ($root.Y + $root.Height * 0.92)) {{ continue }}
                    $rowCandidates += [pscustomobject]@{{ Element = $null; Invoke = $null; CanInvoke = $false; X = [double]$rect.X; Y = [double]$rect.Y; Width = [double]$rect.Width; Height = [double]$rect.Height }}
                }} catch {{ }}
            }}
        }}
        $rowUnique = @()
        foreach ($candidate in ($rowCandidates | Sort-Object @{{ Expression = {{ $_.Width * $_.Height }}; Descending = $true }})) {{
            $sameRow = $false
            foreach ($existing in $rowUnique) {{
                $overlapX = [Math]::Max(0, [Math]::Min($candidate.X + $candidate.Width, $existing.X + $existing.Width) - [Math]::Max($candidate.X, $existing.X))
                $overlapY = [Math]::Max(0, [Math]::Min($candidate.Y + $candidate.Height, $existing.Y + $existing.Height) - [Math]::Max($candidate.Y, $existing.Y))
                $smallerArea = [Math]::Min($candidate.Width * $candidate.Height, $existing.Width * $existing.Height)
                if ($smallerArea -gt 0 -and ($overlapX * $overlapY / $smallerArea) -ge 0.8) {{ $sameRow = $true; break }}
            }}
            if (-not $sameRow) {{ $rowUnique += $candidate }}
        }}
        if ($rowUnique.Count -eq 1) {{
            $unique = @($rowUnique[0])
            $singleCandidateFallback = $true
        }} elseif ($rowUnique.Count -gt 1) {{
            $unique = $rowUnique
        }}
    }}
    if ($unique.Count -ne 1) {{
        $state = if ($unique.Count -eq 0) {{ 'no-exact-result' }} else {{ 'ambiguous' }}
        [pscustomobject]@{{ state = $state; count = $unique.Count }} | ConvertTo-Json -Compress
        exit 0
    }}
    $match = $unique[0]
    if (-not $singleCandidateFallback -and $match.CanInvoke) {{
        $match.Invoke.Invoke()
        $action = 'invoked'
    }} else {{
        $action = 'click'
    }}
    $state = if ($singleCandidateFallback) {{ 'single-candidate' }} else {{ 'opened' }}
    [pscustomobject]@{{ state = $state; action = $action; x = $match.X; y = $match.Y; width = $match.Width; height = $match.Height; count = 1 }} | ConvertTo-Json -Compress
}} catch {{
    [pscustomobject]@{{ state = 'unavailable'; detail = $_.Exception.Message }} | ConvertTo-Json -Compress
}}
"""
    return _run_zalo_uia_script(script)


def _zalo_chat_header_matches(hwnd, group_name: str) -> bool:
    """Confirm the opened conversation shows the full expected name in its header area."""
    target = base64.b64encode(group_name.encode("utf-8")).decode("ascii")
    script = f"""
$ErrorActionPreference = 'Stop'
try {{
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    $targetRaw = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('{target}'))
    $normalizeText = {{ param($value) if ($null -eq $value) {{ return '' }}; return ([string]$value).Normalize([Text.NormalizationForm]::FormC).Replace([char]0x00A0, ' ').Trim() }}
    $target = & $normalizeText $targetRaw
    $nameTargets = @($targetRaw, $target, $target.Normalize([Text.NormalizationForm]::FormD)) | Select-Object -Unique
    $window = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]{int(hwnd)})
    if ($null -eq $window) {{ throw 'Không truy cập được cửa sổ Zalo.' }}
    $root = $window.Current.BoundingRectangle
    $elements = @()
    foreach ($nameTarget in $nameTargets) {{
        $condition = New-Object System.Windows.Automation.PropertyCondition(
            [System.Windows.Automation.AutomationElement]::NameProperty, $nameTarget)
        $elements += $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)
    }}
    $verified = $false
    foreach ($element in $elements) {{
        try {{
            $current = $element.Current
            $rect = $current.BoundingRectangle
            if (-not $current.IsOffscreen -and (& $normalizeText $current.Name) -ceq $target -and -not $rect.IsEmpty -and $rect.X -gt ($root.X + $root.Width * 0.25) -and $rect.Y -lt ($root.Y + $root.Height * 0.24)) {{ $verified = $true; break }}
        }} catch {{ }}
    }}
    if (-not $verified) {{
        $documents = @()
        foreach ($controlType in @([System.Windows.Automation.ControlType]::Document, [System.Windows.Automation.ControlType]::Text)) {{
            $textCondition = New-Object System.Windows.Automation.PropertyCondition(
                [System.Windows.Automation.AutomationElement]::ControlTypeProperty, $controlType)
            $documents += $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $textCondition)
        }}
        $headerTargets = @($targetRaw, $target, $target.Normalize([Text.NormalizationForm]::FormD)) | Select-Object -Unique
        foreach ($document in $documents) {{
            try {{
                $textPattern = $null
                if (-not $document.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern, [ref]$textPattern)) {{ continue }}
                foreach ($headerTarget in ($headerTargets | Select-Object -Unique)) {{
                    $searchRange = $textPattern.DocumentRange.Clone()
                    for ($textAttempt = 0; $textAttempt -lt 30; $textAttempt++) {{
                        $found = $searchRange.FindText($headerTarget, $false, $false)
                        if ($null -eq $found) {{ break }}
                        $beforeRange = $textPattern.DocumentRange.Clone()
                        $beforeRange.MoveEndpointByRange([System.Windows.Automation.TextPatternRangeEndpoint]::End, $found, [System.Windows.Automation.TextPatternRangeEndpoint]::Start)
                        $afterRange = $textPattern.DocumentRange.Clone()
                        $afterRange.MoveEndpointByRange([System.Windows.Automation.TextPatternRangeEndpoint]::Start, $found, [System.Windows.Automation.TextPatternRangeEndpoint]::End)
                        $linePrefix = [regex]::Split($beforeRange.GetText(-1), '[\r\n]')[-1]
                        $lineSuffix = [regex]::Split($afterRange.GetText(-1), '[\r\n]')[0]
                        $lineText = & $normalizeText ($linePrefix + $headerTarget + $lineSuffix)
                        if ($lineText -ceq $target) {{
                            $rectangles = $found.GetBoundingRectangles()
                            for ($rectIndex = 0; $rectIndex + 3 -lt $rectangles.Length; $rectIndex += 4) {{
                                $x = [double]$rectangles[$rectIndex]
                                $y = [double]$rectangles[$rectIndex + 1]
                                if ($x -gt ($root.X + $root.Width * 0.25) -and $y -lt ($root.Y + $root.Height * 0.24)) {{ $verified = $true; break }}
                            }}
                        }}
                        if ($verified) {{ break }}
                        $searchRange.MoveEndpointByRange([System.Windows.Automation.TextPatternRangeEndpoint]::Start, $found, [System.Windows.Automation.TextPatternRangeEndpoint]::End)
                    }}
                    if ($verified) {{ break }}
                }}
                if ($verified) {{ break }}
            }} catch {{ }}
        }}
    }}
    $state = if ($verified) {{ 'verified' }} else {{ 'unverified' }}
    [pscustomobject]@{{ state = $state }} | ConvertTo-Json -Compress
}} catch {{
    [pscustomobject]@{{ state = 'unverified'; detail = $_.Exception.Message }} | ConvertTo-Json -Compress
}}
"""
    return _run_zalo_uia_script(script).get("state") == "verified"


class ZaloTargetVerificationError(RuntimeError):
    pass


def _click_zalo_search_result(hwnd, result: dict) -> None:
    """Open the sole exact result at its UI Automation bounds when it has no Invoke pattern."""
    user32 = _windows_user32()
    _ensure_zalo_foreground(hwnd)
    x = int(float(result["x"]) + float(result["width"]) / 2)
    y = int(float(result["y"]) + float(result["height"]) / 2)
    if not user32.SetCursorPos(x, y):
        raise RuntimeError("Không thể đưa con trỏ vào kết quả nhóm Zalo đã khớp.")
    user32.mouse_event(0x0002, 0, 0, 0, 0)
    user32.mouse_event(0x0004, 0, 0, 0, 0)


def _search_zalo_windows(group_name: str):
    """Search for the saved group name without opening an unverified result."""
    hwnd = _find_zalo_window()
    _activate_zalo_window(hwnd)
    time.sleep(0.25)
    _click_zalo_search(hwnd)
    time.sleep(0.15)
    _press_combo(0x11, 0x41, target_hwnd=hwnd)  # Ctrl+A in the search field
    _paste_unicode(group_name, target_hwnd=hwnd)
    time.sleep(0.9)
    return hwnd


def _paste_windows_draft_to_current_chat(
    draft: dict,
    target_hwnd=None,
    expected_group: str | None = None,
    prepared_images: tuple[list[tuple[Path, str]], list[str], int] | None = None,
) -> tuple[int, int, list[str]]:
    """Paste into the currently selected Zalo chat; never sends the message."""
    if prepared_images is None:
        with tempfile.TemporaryDirectory(prefix="stem-zalo-images-") as temp_directory:
            image_bundle = _download_draft_images(draft, Path(temp_directory))
            return _paste_windows_draft_to_current_chat(
                draft, target_hwnd, expected_group, image_bundle
            )
    image_files, image_failures, total_images = prepared_images
    hwnd = target_hwnd or _find_zalo_window()
    user32 = _windows_user32()
    _activate_zalo_window(hwnd)
    time.sleep(0.12)
    if expected_group and not _zalo_chat_header_matches(hwnd, expected_group):
        raise ZaloTargetVerificationError(
            f"Nhóm đang mở không xác minh được là “{expected_group}”; tool đã dừng trước khi dán."
        )

    client = wintypes.RECT()
    if not user32.GetClientRect(hwnd, ctypes.byref(client)):
        raise RuntimeError("Không đọc được kích thước cửa sổ Zalo.")
    width, height = client.right - client.left, client.bottom - client.top
    point = wintypes.POINT(int(width * 0.64), height - max(58, int(height * 0.085)))
    if not user32.ClientToScreen(hwnd, ctypes.byref(point)):
        raise RuntimeError("Không xác định được ô soạn tin nhắn Zalo.")
    _ensure_zalo_foreground(hwnd)
    if not user32.SetCursorPos(point.x, point.y):
        raise RuntimeError("Không thể đưa con trỏ vào ô soạn tin nhắn Zalo.")
    user32.mouse_event(0x0002, 0, 0, 0, 0)
    user32.mouse_event(0x0004, 0, 0, 0, 0)
    time.sleep(0.15)
    _paste_unicode(str(draft.get("message", "")), target_hwnd=hwnd)

    pasted_images = 0
    for image_path, label in image_files:
        try:
            _ensure_zalo_foreground(hwnd)
            _copy_image_to_windows_clipboard(image_path)
            _press_combo(0x11, 0x56, target_hwnd=hwnd)  # Ctrl+V image only; never send.
            pasted_images += 1
            time.sleep(0.35)
        except Exception as error:
            image_failures.append(f"{label}: {error}")

    return pasted_images, total_images, image_failures


def prepare_zalo_pc(draft: dict, group_name: str) -> tuple[int, int, list[str]]:
    """Stage a draft in the matching desktop chat without sending it."""
    if sys.platform == "darwin":
        with tempfile.TemporaryDirectory(prefix="stem-zalo-images-") as temp_directory:
            image_files, image_failures, total_images = _download_draft_images(draft, Path(temp_directory))
            return prepare_zalo_macos(draft, group_name, image_files, image_failures, total_images)
    if os.name == "nt":
        raise RuntimeError("Windows cần chọn và xác nhận nhóm trước khi dán. Hãy dùng luồng xác nhận của tool.")
    raise RuntimeError("Tool Zalo hiện chỉ hỗ trợ Windows và macOS.")


def _paste_result_payload(group_name: str, pasted_images: int, total_images: int, image_failures: list[str]) -> dict:
    if total_images and image_failures:
        failed_summary = "; ".join(image_failures[:3])
        if len(image_failures) > 3:
            failed_summary += f"; và {len(image_failures) - 3} ảnh khác"
        message = f"Đã dán thông báo và {pasted_images}/{total_images} ảnh vào nhóm “{group_name}”; chưa gửi. Ảnh chưa dán được: {failed_summary}. Kiểm tra link và quyền chia sẻ Drive."
    elif total_images:
        message = f"Đã dán thông báo và {pasted_images} ảnh vào nhóm “{group_name}”; chưa gửi."
    else:
        message = f"Đã dán thông báo vào nhóm “{group_name}”; chưa gửi. Tuần này không có link ảnh."
    return {"ok": True, "message": message, "pastedImages": pasted_images, "totalImages": total_images, "imageWarnings": image_failures}


def load_groups() -> dict[str, object]:
    try:
        value = json.loads(GROUPS_FILE.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def get_service_group_name(groups: dict[str, object], school_id: str, service: str) -> str:
    value = groups.get(school_id)
    if isinstance(value, dict):
        return str(value.get(service, "")).strip() if service in ("stem", "digital") else str(value.get("legacy", "")).strip()
    # Old drafts that predate program-specific routing can still use their legacy mapping.
    if not service and isinstance(value, str):
        return value.strip()
    return ""


def save_groups(groups: dict[str, object]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    temporary_file = GROUPS_FILE.with_suffix(".tmp")
    temporary_file.write_text(json.dumps(groups, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary_file.replace(GROUPS_FILE)


PAGE = r'''<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>STEM Manager · Bản nháp Zalo</title>
<style>
:root{font-family:Segoe UI,Arial,sans-serif;color:#182230;background:#f4f6f9}*{box-sizing:border-box}body{margin:0}.top{background:#a90012;color:#fff;padding:15px max(20px,calc((100vw - 1040px)/2));font-weight:700}.wrap{max-width:1040px;margin:24px auto;padding:0 16px}.grid{display:grid;grid-template-columns:245px minmax(0,1fr);gap:18px}.panel{background:#fff;border:1px solid #dfe4eb;border-radius:12px;box-shadow:0 2px 7px #15243b0d;padding:18px}.queue{display:flex;flex-direction:column;gap:7px}.draft-btn{border:1px solid #e2e7ee;background:#fff;text-align:left;padding:10px;border-radius:8px;cursor:pointer;color:#243247}.draft-btn.active{border-color:#c41224;background:#fff6f6}.muted{color:#68768b;font-size:13px}.tag{display:inline-block;background:#fff0f1;color:#a90012;border-radius:20px;padding:5px 9px;font-size:12px;font-weight:600}h1{font-size:21px;margin:0 0 5px}h2{font-size:15px;margin:18px 0 8px}label{display:block;font-size:13px;font-weight:600;margin:14px 0 6px}input,textarea{font:inherit;width:100%;border:1px solid #d9e0e8;border-radius:8px;padding:10px;color:#172235;background:#fff}textarea{min-height:230px;resize:vertical;line-height:1.5}.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}button,.linkbtn{font:inherit;border:0;border-radius:8px;padding:10px 14px;background:#b10b1d;color:#fff;text-decoration:none;cursor:pointer;font-weight:600}.secondary{background:#fff;color:#26364c;border:1px solid #d5dce5}.lesson{padding:10px 0;border-top:1px solid #edf0f4}.lesson:first-child{border-top:0}.lesson-title{font-weight:600}.note{color:#ad1525;font-style:italic;margin-top:4px;font-size:13px}.media a{font-size:13px;color:#075db5;margin-right:12px}.empty{padding:20px;border:1px dashed #cbd4df;border-radius:8px;color:#67758a}.status{min-height:20px;margin-top:9px;color:#a20d1d;font-size:13px}.hint{background:#f7f8fa;border-radius:8px;padding:11px;color:#59677a;font-size:13px;line-height:1.5;margin-top:14px}@media(max-width:700px){.grid{grid-template-columns:1fr}.queue{max-height:190px;overflow:auto}}
</style></head><body><header class="top">STEM Manager <span style="font-weight:400">· Bản nháp Zalo</span></header>
<main class="wrap"><div class="grid"><aside class="panel"><h2 style="margin-top:0">Bản nháp đã nhận</h2><div id="queue" class="queue"></div><p id="queue-empty" class="muted">Chưa có bản nháp nào trên máy này.</p><p class="muted" style="margin-top:14px">Tool lưu tối đa 100 bản nháp gần nhất trên máy này, kể cả khi khởi động lại.</p></aside>
<section class="panel"><div id="draft-empty" class="empty">Chọn một bản nháp để xem nội dung. Hãy gửi bản nháp từ màn hình báo bài trên website.</div><div id="draft" hidden>
<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap"><div><h1 id="school"></h1><div id="meta" class="muted"></div></div><span id="service" class="tag"></span></div>
<h2>Nhóm Zalo nhận thông báo</h2><label id="group-label" for="group">Tên nhóm chính xác cho chương trình</label><input id="group" placeholder="Nhập đúng tên nhóm Zalo của chương trình"><div id="legacy-group-note" class="muted"></div><div class="actions"><button id="save-group" class="secondary">Lưu nhóm cho chương trình</button><button id="open-zalo">Tự tìm nhóm và dán</button><button id="confirm-group" class="secondary" hidden>Tôi đã chọn đúng nhóm · dán nội dung</button></div>
<label for="message">Nội dung bản nháp · có thể chỉnh trước khi sao chép</label><textarea id="message"></textarea><div class="actions"><button id="copy-message">Sao chép nội dung</button><button id="copy-group" class="secondary">Sao chép tên nhóm</button></div>
<h2>Bài học và hình ảnh</h2><div id="lessons"></div><div id="tool-hint" class="hint">Tool tự mở nhóm nếu tìm được duy nhất một kết quả trùng tên chính xác và xác minh được tiêu đề; nếu không chắc, tool dừng để bạn chọn thủ công. Sau khi xác định nhóm, tool tải ảnh Drive có quyền xem công khai, dán nội dung và ảnh rồi dừng lại. Hãy kiểm tra đúng nhóm, nội dung và ảnh trong Zalo Desktop rồi tự nhấn gửi. Tool không tự gửi tin.</div><div id="status" class="status" role="status"></div></div></section></div></main>
<script>
const $=id=>document.getElementById(id);let current=null;let queueItems=[];fetch('/api/health').then(r=>r.json()).then(info=>{if(info.platform==='darwin')$('tool-hint').textContent='Trên Mac, hãy cấp quyền Trợ năng và Automation cho ứng dụng. Tool tìm nhóm, hỏi bạn xác nhận khi không đọc được tên cửa sổ, rồi dán nội dung và ảnh; không tự gửi.'}).catch(()=>{});
function safeUrl(value){try{const u=new URL(value);return u.protocol==='https:'?u.href:null}catch{return null}}
function setStatus(text){$('status').textContent=text}
function renderQueue(){const root=$('queue');root.replaceChildren();$('queue-empty').hidden=queueItems.length>0;for(const d of queueItems){const b=document.createElement('button');b.className='draft-btn'+(current&&current.id===d.id?' active':'');const service=d.service==='stem'?'STEM':d.service==='digital'?'Công dân số':'Chưa rõ chương trình';b.textContent=`${d.school?.name||'Trường'} · ${service} · ${d.week?.label||''}`;b.onclick=()=>selectDraft(d.id);root.appendChild(b)}}
function renderLessons(items){const root=$('lessons');root.replaceChildren();if(!items?.length){root.textContent='Không có chi tiết bài học.';return}for(const item of items){const box=document.createElement('div');box.className='lesson';const title=document.createElement('div');title.className='lesson-title';title.textContent=`Khối ${item.grade}: ${item.title}${item.lessonNo?` (Bài ${item.lessonNo})`:''}`;box.appendChild(title);if(item.note){const note=document.createElement('div');note.className='note';note.textContent=`Lưu ý: ${item.note}`;box.appendChild(note)}const url=safeUrl(item.driveImageUrl||'');if(url){const media=document.createElement('div');media.className='media';const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noreferrer';a.textContent='Mở hình ảnh/Drive';media.appendChild(a);box.appendChild(media)}root.appendChild(box)}}
async function selectDraft(id){const r=await fetch(`/api/drafts?id=${encodeURIComponent(id)}`);const data=await r.json().catch(()=>({}));if(!r.ok){current=null;$('draft').hidden=true;$('draft-empty').hidden=false;$('draft-empty').textContent=data.error||'Không tải được bản nháp.';setStatus('Bản nháp này không còn khả dụng. Hãy tạo lại từ màn hình báo bài trên website.');return}current=data;$('draft-empty').hidden=true;$('draft').hidden=false;$('confirm-group').hidden=true;$('school').textContent=current.school?.name||'Trường';$('meta').textContent=`${current.school?.code||''} · ${current.program||''} · ${current.academicYear||''} · ${current.week?.label||''} · ${current.week?.start||''} – ${current.week?.end||''}`;const serviceLabel=current.service==='stem'?'STEM':'Công dân số';$('service').textContent=serviceLabel;$('group-label').textContent=`Tên nhóm Zalo chính xác cho ${serviceLabel}`;$('message').value=current.message||'';const groups=await fetch(`/api/groups?schoolId=${encodeURIComponent(current.school?.id||'')}&service=${encodeURIComponent(current.service||'')}`).then(x=>x.json()).catch(()=>({}));$('group').value=current.zaloGroupName||groups.groupName||'';$('legacy-group-note').textContent=groups.legacyGroupName?`Có cấu hình nhóm cũ “${groups.legacyGroupName}”. Hãy chọn và lưu nhóm riêng cho ${serviceLabel}; tool không tự dùng cấu hình cũ để tránh dán nhầm.`:'';renderLessons(current.lessons||[]);setStatus('');renderQueue()}
async function load(){const r=await fetch('/api/drafts');if(!r.ok)throw new Error('Không tải được danh sách bản nháp.');queueItems=await r.json();renderQueue();const requested=new URLSearchParams(location.search).get('draft');if(requested){if(!queueItems.some(x=>x.id===requested)){current=null;$('draft').hidden=true;$('draft-empty').hidden=false;$('draft-empty').textContent='Không tìm thấy mã bản nháp này trên tool. Hãy tạo lại từ màn hình báo bài trên website.';setStatus('Link bản nháp không hợp lệ hoặc đã bị xóa. Tool sẽ không tự mở một bản nháp khác.');return}await selectDraft(requested)}else if(queueItems.length)await selectDraft(queueItems[0].id)}
async function saveGroup(){if(!current){setStatus('Chưa có bản nháp được chọn. Hãy mở link cấu hình nhóm từ website.');return false}const groupName=$('group').value.trim();if(!groupName){setStatus('Nhập tên nhóm Zalo trước khi lưu.');return false}try{const service=current.service||'';const r=await fetch('/api/groups',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({schoolId:current.school.id,service,groupName})});const data=await r.json().catch(()=>({}));if(!r.ok){setStatus(data.error||`Lưu nhóm thất bại (HTTP ${r.status}).`);return false}const check=await fetch(`/api/groups?schoolId=${encodeURIComponent(current.school.id)}&service=${encodeURIComponent(service)}`);const saved=await check.json().catch(()=>({}));if(!check.ok||saved.groupName!==groupName){setStatus('Tool đã nhận yêu cầu nhưng chưa xác nhận được tên nhóm đã lưu. Hãy khởi động lại tool rồi thử lại.');return false}setStatus(`Đã lưu và xác nhận nhóm ${current.service==='stem'?'STEM':'Công dân số'} cho trường này.`);return true}catch(error){setStatus(`Không lưu được tên nhóm: ${error.message||error}`);return false}}
$('save-group').onclick=async()=>{await saveGroup()};
$('copy-message').onclick=async()=>{try{await navigator.clipboard.writeText($('message').value);setStatus('Đã sao chép nội dung. Dán vào ô chat Zalo sau khi kiểm tra nhóm.')}catch{setStatus('Trình duyệt chặn sao chép. Hãy chọn nội dung rồi sao chép thủ công.')}};
$('copy-group').onclick=async()=>{try{await navigator.clipboard.writeText($('group').value);setStatus('Đã sao chép tên nhóm.')}catch{setStatus('Không sao chép được tên nhóm.')}};
$('open-zalo').onclick=async()=>{if(!current){setStatus('Không còn bản nháp để xử lý. Hãy tạo lại từ màn hình báo bài trên website.');return}if(!await saveGroup())return;try{const r=await fetch('/api/prepare-in-zalo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({draftId:current.id,message:$('message').value,zaloGroupName:$('group').value.trim()})});const result=await r.json().catch(()=>({}));if(r.ok&&result.needsGroupSelection){$('confirm-group').hidden=false;setStatus(result.message||'Không thể xác minh duy nhất nhóm trùng tên. Hãy chọn đúng nhóm rồi xác nhận để dán.')}else setStatus(r.ok?(result.message||'Đã dán nội dung vào Zalo; chưa gửi.'):(result.error||`Không thể tìm nhóm trong Zalo Desktop (HTTP ${r.status}).`))}catch(error){setStatus(`Không kết nối được tool Zalo Desktop: ${error.message||error}`)}};
$('confirm-group').onclick=async()=>{if(!current)return;$('confirm-group').disabled=true;try{const r=await fetch('/api/confirm-group-selection',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({draftId:current.id})});const result=await r.json().catch(()=>({}));setStatus(r.ok?(result.message||'Đã dán nội dung vào Zalo; chưa gửi.'):(result.error||`Không thể dán nội dung (HTTP ${r.status}).`));if(r.ok)$('confirm-group').hidden=true}catch(error){setStatus(`Không kết nối được tool Zalo Desktop: ${error.message||error}`)}finally{$('confirm-group').disabled=false}};
load().catch(error=>setStatus(`Không tải được bản nháp: ${error.message||error}`));
</script></body></html>'''


class SingleInstanceThreadingHTTPServer(ThreadingHTTPServer):
    # Keep one local tool instance on the configured port, especially on Windows.
    allow_reuse_address = False

    def server_bind(self) -> None:
        if os.name == "nt" and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class Handler(BaseHTTPRequestHandler):
    server_version = "STEMZaloDraft/1.0"

    def log_message(self, _format: str, *_args) -> None:
        # Draft contents and school names can be operational data; keep request logs off.
        return

    def _send(self, status: int, payload: bytes, content_type: str = "application/json; charset=utf-8") -> None:
        origin = self.headers.get("Origin", "")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def _json(self, status: int, value) -> None:
        self._send(status, json.dumps(value, ensure_ascii=False).encode("utf-8"))

    def _body(self) -> dict:
        size = int(self.headers.get("Content-Length", "0"))
        if size <= 0 or size > MAX_BODY:
            raise ValueError("Nội dung rỗng hoặc vượt quá giới hạn 1 MB.")
        value = json.loads(self.rfile.read(size).decode("utf-8"))
        if not isinstance(value, dict):
            raise ValueError("Dữ liệu bản nháp không hợp lệ.")
        return value

    def _origin_allowed(self) -> bool:
        origin = self.headers.get("Origin")
        return not origin or origin.rstrip("/") in ALLOWED_ORIGINS

    def _host_allowed(self) -> bool:
        host = self.headers.get("Host", "").strip().lower()
        return host in {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}

    def do_OPTIONS(self) -> None:
        if not self._host_allowed():
            self._json(403, {"error": "Host của tool không hợp lệ."})
            return
        if not self._origin_allowed():
            self._json(403, {"error": "Nguồn website chưa được cho phép. Cấu hình STEM_ZALO_TOOL_ALLOWED_ORIGINS."})
            return
        self.send_response(204)
        origin = self.headers.get("Origin", "")
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def do_GET(self) -> None:
        if not self._host_allowed():
            self._json(403, {"error": "Host của tool không hợp lệ."})
            return
        if not self._origin_allowed():
            self._json(403, {"error": "Nguồn website chưa được cho phép."})
            return
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        if path == "/":
            self._send(200, PAGE.encode("utf-8"), "text/html; charset=utf-8")
        elif path == "/api/health":
            self._json(200, {"ok": True, "platform": sys.platform})
        elif path == "/api/drafts":
            draft_id = parse_qs(parsed.query).get("id", [None])[0]
            with drafts_lock:
                if draft_id:
                    draft = drafts.get(draft_id)
                    response = (200, dict(draft)) if draft else (404, {"error": "Không tìm thấy bản nháp đã lưu."})
                else:
                    response = (200, [{"id": key, "school": draft.get("school", {}), "service": draft.get("service", ""), "program": draft.get("program", ""), "week": draft.get("week", {})} for key, draft in reversed(list(drafts.items()))])
            self._json(*response)
        elif path == "/api/groups":
            query = parse_qs(parsed.query)
            school_id = query.get("schoolId", [""])[0]
            service = query.get("service", [""])[0].strip().lower()
            with groups_lock:
                groups = load_groups()
                value = groups.get(school_id)
                if service in ("stem", "digital"):
                    group_name = get_service_group_name(groups, school_id, service)
                    legacy_name = value.strip() if isinstance(value, str) else str(value.get("legacy", "")).strip() if isinstance(value, dict) else ""
                    self._json(200, {"groupName": group_name, "legacyGroupName": legacy_name})
                else:
                    group_name = value.strip() if isinstance(value, str) else ""
                    self._json(200, {"groupName": group_name})
        else:
            self._json(404, {"error": f"Không tìm thấy đường dẫn: {path}"})

    def do_POST(self) -> None:
        if not self._host_allowed():
            self._json(403, {"error": "Host của tool không hợp lệ."})
            return
        if not self._origin_allowed():
            self._json(403, {"error": "Nguồn website chưa được cho phép. Cấu hình STEM_ZALO_TOOL_ALLOWED_ORIGINS."})
            return
        path = urlparse(self.path).path.rstrip("/") or "/"
        if path == "/api/prepare-in-zalo":
            if not zalo_automation_lock.acquire(blocking=False):
                self._json(409, {"error": "Tool đang thao tác với Zalo. Hãy chờ thao tác hiện tại hoàn tất rồi thử lại."})
                return
            try:
                body = self._body()
                draft_id = str(body.get("draftId", ""))
                with drafts_lock:
                    stored_draft = drafts.get(draft_id)
                    draft = dict(stored_draft) if stored_draft else None
                if not draft:
                    self._json(404, {"error": "Không tìm thấy bản nháp đã lưu. Hãy tải lại link bản nháp hoặc tạo lại từ màn hình báo bài trên website."})
                    return
                if "message" in body:
                    message = body.get("message")
                    if not isinstance(message, str):
                        raise ValueError("Nội dung thông báo không hợp lệ.")
                    draft["message"] = message
                if "zaloGroupName" in body:
                    group_name = body.get("zaloGroupName")
                    if not isinstance(group_name, str) or len(group_name.strip()) > 300:
                        raise ValueError("Tên nhóm Zalo không hợp lệ.")
                    draft["zaloGroupName"] = group_name.strip()
                if "message" in body or "zaloGroupName" in body:
                    with drafts_lock:
                        if draft_id not in drafts:
                            self._json(404, {"error": "Bản nháp vừa hết hiệu lực. Hãy tạo lại từ màn hình báo bài trên website."})
                            return
                        updated_drafts = dict(drafts)
                        updated_drafts[draft_id] = draft
                        save_drafts(updated_drafts)
                        drafts.clear()
                        drafts.update(updated_drafts)
                school_id = str(draft.get("school", {}).get("id", ""))
                service = str(draft.get("service", "")).strip().lower()
                if "zaloGroupName" in draft:
                    payload_group = draft.get("zaloGroupName")
                    if not isinstance(payload_group, str):
                        raise ValueError("Tên nhóm Zalo không hợp lệ.")
                    group_name = payload_group.strip()
                else:
                    # Legacy drafts from older website builds used the per-machine mapping.
                    with groups_lock:
                        group_name = get_service_group_name(load_groups(), school_id, service)
                if len(group_name) > 300:
                    raise ValueError("Tên nhóm Zalo vượt quá 300 ký tự.")
                if not group_name:
                    service_label = "STEM" if service == "stem" else "Công dân số" if service == "digital" else "chương trình"
                    self._json(409, {"code": "GROUP_NOT_MAPPED", "error": f"Trường này chưa được cấu hình nhóm Zalo riêng cho {service_label}. Hãy mở cấu hình từ lượt báo bài này và lưu đúng nhóm trước."})
                    return
                if os.name == "nt":
                    # Images download in parallel before Zalo is focused, avoiding a
                    # long period where a user could switch the active conversation.
                    prepared_images = _timed_call("prepare-images", _prepare_draft_images, draft_id, draft)
                    hwnd = _timed_call("search-zalo", _search_zalo_windows, group_name)
                    # The UI Automation script already waits for a stable result list;
                    # avoid starting multiple PowerShell processes to poll the same search.
                    match_result = _timed_call("match-zalo-result", _open_exact_zalo_search_result, hwnd, group_name)
                    auto_opened = match_result.get("state") in ("opened", "single-candidate")
                    if auto_opened and match_result.get("action") == "click":
                        _click_zalo_search_result(hwnd, match_result)
                    if auto_opened:
                        try:
                            pasted_images, total_images, image_failures = _timed_call(
                                "verify-and-paste",
                                _paste_windows_draft_to_current_chat,
                                draft,
                                target_hwnd=hwnd,
                                expected_group=group_name,
                                prepared_images=prepared_images,
                            )
                        except ZaloTargetVerificationError:
                            auto_opened = False
                        else:
                            _remove_image_cache(draft_id)
                            self._json(200, _paste_result_payload(group_name, pasted_images, total_images, image_failures))
                            return

                    now = time.time()
                    with pending_group_selections_lock:
                        expired = [key for key, value in pending_group_selections.items() if now - value.get("createdAt", now) > GROUP_SELECTION_TTL_SECONDS]
                        for key in expired:
                            pending_group_selections.pop(key, None)
                            _remove_image_cache(key)
                        pending_group_selections[draft_id] = {"groupName": group_name, "createdAt": now}
                    if match_result.get("state") == "ambiguous":
                        fallback_message = f"Có {match_result.get('count')} kết quả cùng tên “{group_name}”; tool chưa mở hay dán gì. Hãy chọn đúng nhóm thủ công rồi xác nhận."
                    elif match_result.get("state") in ("opened", "single-candidate"):
                        fallback_message = f"Tool đã mở kết quả “{group_name}” nhưng chưa xác minh được tiêu đề chat, nên chưa dán. Hãy kiểm tra nhóm rồi xác nhận để dán."
                    elif match_result.get("state") == "unavailable":
                        fallback_message = f"Tool không đọc được danh sách kết quả Zalo ({match_result.get('detail', 'UI Automation không khả dụng')}); chưa mở hay dán gì. Hãy chọn đúng nhóm thủ công rồi xác nhận."
                    else:
                        fallback_message = f"Tool chưa đọc và xác nhận được kết quả khớp chính xác “{group_name}”. Zalo có thể vẫn đang hiển thị kết quả; tool chưa mở hay dán gì. Hãy chọn đúng nhóm thủ công rồi xác nhận."
                    self._json(200, {
                        "ok": True,
                        "needsGroupSelection": True,
                        "draftId": draft_id,
                        "groupName": group_name,
                        "message": fallback_message,
                    })
                    return

                pasted_images, total_images, image_failures = prepare_zalo_pc(draft, group_name)
                self._json(200, _paste_result_payload(group_name, pasted_images, total_images, image_failures))
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError) as error:
                self._json(400, {"error": str(error)})
            except Exception as error:
                self._json(500, {"error": str(error) or "Không thể thao tác với Zalo Desktop."})
            finally:
                zalo_automation_lock.release()
            return
        if path == "/api/confirm-group-selection":
            if not zalo_automation_lock.acquire(blocking=False):
                self._json(409, {"error": "Tool đang thao tác với Zalo. Hãy chờ thao tác hiện tại hoàn tất rồi thử lại."})
                return
            try:
                if os.name != "nt":
                    self._json(400, {"error": "Xác nhận chọn nhóm thủ công hiện chỉ dùng cho tool Windows."})
                    return
                body = self._body()
                draft_id = str(body.get("draftId", "")).strip()
                with pending_group_selections_lock:
                    pending = pending_group_selections.get(draft_id)
                if not pending:
                    self._json(409, {"error": "Không còn lượt chọn nhóm đang chờ. Hãy tìm nhóm lại từ màn hình báo bài."})
                    return
                if time.time() - pending.get("createdAt", 0) > GROUP_SELECTION_TTL_SECONDS:
                    with pending_group_selections_lock:
                        pending_group_selections.pop(draft_id, None)
                    _remove_image_cache(draft_id)
                    self._json(409, {"error": "Lượt chọn nhóm đã hết hạn. Hãy tìm nhóm lại rồi xác nhận trong 15 phút."})
                    return
                with drafts_lock:
                    stored_draft = drafts.get(draft_id)
                    draft = dict(stored_draft) if stored_draft else None
                if not draft:
                    self._json(404, {"error": "Bản nháp đã hết hiệu lực. Hãy tạo lại từ màn hình báo bài trên website."})
                    return
                school_id = str(draft.get("school", {}).get("id", ""))
                service = str(draft.get("service", "")).strip().lower()
                current_group = str(draft.get("zaloGroupName", "")).strip()
                if not current_group:
                    # Legacy drafts from older website builds used the per-machine mapping.
                    with groups_lock:
                        current_group = get_service_group_name(load_groups(), school_id, service)
                if not current_group or current_group != pending.get("groupName"):
                    self._json(409, {"error": "Tên nhóm đã cấu hình thay đổi sau khi mở kết quả tìm kiếm. Hãy tạo lại lượt dán để tránh dùng nhầm nhóm."})
                    return
                prepared_images = _timed_call("prepare-images", _prepare_draft_images, draft_id, draft)
                # This endpoint is an explicit user confirmation after manual selection;
                # unlike the automatic path, the user is the target-selection authority.
                pasted_images, total_images, image_failures = _timed_call(
                    "paste-manual-group",
                    _paste_windows_draft_to_current_chat,
                    draft,
                    prepared_images=prepared_images,
                )
                with pending_group_selections_lock:
                    pending_group_selections.pop(draft_id, None)
                _remove_image_cache(draft_id)
                self._json(200, _paste_result_payload(current_group, pasted_images, total_images, image_failures))
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError) as error:
                self._json(400, {"error": str(error)})
            except Exception as error:
                self._json(500, {"error": str(error) or "Không thể dán vào Zalo Desktop."})
            finally:
                zalo_automation_lock.release()
            return
        if path != "/api/drafts":
            self._json(404, {"error": f"Không tìm thấy đường dẫn: {path}"})
            return
        try:
            draft = self._body()
            school = draft.get("school")
            week = draft.get("week")
            if not isinstance(school, dict) or not school.get("id") or not school.get("name") or not isinstance(week, dict) or not isinstance(draft.get("message"), str):
                raise ValueError("Thiếu trường, tuần hoặc nội dung thông báo.")
            draft_id = secrets.token_urlsafe(12)
            draft["createdAt"] = datetime.now(timezone.utc).isoformat()
            evicted_draft_ids: list[str] = []
            with drafts_lock:
                updated_drafts = dict(drafts)
                updated_drafts[draft_id] = draft
                while len(updated_drafts) > MAX_DRAFTS:
                    evicted_id = next(iter(updated_drafts))
                    updated_drafts.pop(evicted_id)
                    evicted_draft_ids.append(evicted_id)
                save_drafts(updated_drafts)
                drafts.clear()
                drafts.update(updated_drafts)
            for evicted_id in evicted_draft_ids:
                _remove_image_cache(evicted_id)
            _schedule_draft_image_prefetch(draft_id, draft)
            self._json(201, {"id": draft_id})
        except (ValueError, json.JSONDecodeError, UnicodeDecodeError) as error:
            self._json(400, {"error": str(error)})
        except OSError as error:
            self._json(500, {"error": f"Không lưu được bản nháp trên máy này: {error}"})

    def do_PUT(self) -> None:
        if not self._host_allowed():
            self._json(403, {"error": "Host của tool không hợp lệ."})
            return
        if not self._origin_allowed():
            self._json(403, {"error": "Nguồn website chưa được cho phép."})
            return
        path = urlparse(self.path).path.rstrip("/") or "/"
        if path != "/api/groups":
            self._json(404, {"error": f"Không tìm thấy đường dẫn: {path}"})
            return
        try:
            body = self._body()
            school_id = str(body.get("schoolId", "")).strip()
            group_name = str(body.get("groupName", "")).strip()
            service = str(body.get("service", "")).strip().lower()
            if not school_id or len(school_id) > 200 or len(group_name) > 300:
                raise ValueError("Mã trường hoặc tên nhóm không hợp lệ.")
            with groups_lock:
                groups = load_groups()
                if service in ("stem", "digital"):
                    current = groups.get(school_id)
                    school_groups = dict(current) if isinstance(current, dict) else ({"legacy": current} if isinstance(current, str) and current else {})
                    if group_name:
                        school_groups[service] = group_name
                    else:
                        school_groups.pop(service, None)
                    if school_groups:
                        groups[school_id] = school_groups
                    else:
                        groups.pop(school_id, None)
                elif not service:
                    # Keep the old API shape for older website clients; new drafts never dispatch through this fallback.
                    if group_name:
                        groups[school_id] = group_name
                    else:
                        groups.pop(school_id, None)
                else:
                    raise ValueError("Chương trình không hợp lệ. Chọn STEM hoặc Công dân số.")
                save_groups(groups)
            self._json(200, {"ok": True})
        except (ValueError, json.JSONDecodeError, UnicodeDecodeError) as error:
            self._json(400, {"error": str(error)})
        except OSError as error:
            self._json(500, {"error": f"Không ghi được cấu hình nhóm vào {GROUPS_FILE}: {error}"})


def main() -> int:
    try:
        _prune_image_cache()
        server = SingleInstanceThreadingHTTPServer((HOST, PORT), Handler)
    except OSError as error:
        if getattr(error, "winerror", None) == 10048 or getattr(error, "errno", None) == errno.EADDRINUSE:
            _safe_print(f"Cổng {PORT} đang được tiến trình khác sử dụng. Hãy đóng tool Zalo cũ rồi thử lại.")
        else:
            _safe_print(f"Không khởi động được tool trên cổng {PORT}: {error}")
        return 2
    server.daemon_threads = True
    address = f"http://127.0.0.1:{PORT}"
    _safe_print(f"Tool soạn báo bài Zalo Desktop đang chạy tại {address}")
    _safe_print("Đang chờ yêu cầu từ website. Tool chỉ dán nội dung, không tự gửi tin nhắn.")
    _safe_print("Trang cấu hình nhóm sẽ mở từ link bản nháp khi cần.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        _safe_print("Đã dừng tool bản nháp Zalo.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
