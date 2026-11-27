"""Local Zalo draft companion for STEM Manager."""
from __future__ import annotations

import base64
import csv
from concurrent.futures import Future, ThreadPoolExecutor
import errno
import hashlib
import html
import io
import json
import os
import re
import secrets
import shutil
import socket
import struct
import ctypes
import subprocess
import sys
import threading
import tempfile
import time
import unicodedata
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from urllib import error as url_error
from urllib import request as url_request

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
else:
    DATA_DIR = Path.home() / "AppData" / "Local" / "STEMManagerZaloTool"
DRAFTS_FILE = DATA_DIR / "drafts.json"
IMAGE_CACHE_DIR = DATA_DIR / "image-cache"
IMAGE_CACHE_TTL_SECONDS = 24 * 60 * 60
MAX_DRAFTS = 100

drafts_lock = threading.RLock()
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
        user32.IsZoomed.argtypes = [wintypes.HWND]
        user32.IsZoomed.restype = wintypes.BOOL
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
                # Some Windows security configurations deny even limited
                # process queries. Zalo's native top-level window is titled
                # exactly "Zalo"; accept only that exact title as a safe
                # fallback (browser tabs normally include the browser name).
                if title.value.strip().casefold() == "zalo":
                    bounds = wintypes.RECT()
                    if user32.GetWindowRect(hwnd, ctypes.byref(bounds)):
                        width = max(0, bounds.right - bounds.left)
                        height = max(0, bounds.bottom - bounds.top)
                        if width >= 420 and height >= 360:
                            candidates.append(((2, width * height), hwnd))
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
                            large_window = width >= 420 and height >= 360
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


    def _set_zalo_fixed_size(hwnd):
        """Restore Zalo and center it at a stable, screen-bounded working size."""
        user32 = _windows_user32()

        class _MonitorInfo(ctypes.Structure):
            _fields_ = [
                ("cbSize", wintypes.DWORD),
                ("rcMonitor", wintypes.RECT),
                ("rcWork", wintypes.RECT),
                ("dwFlags", wintypes.DWORD),
            ]

        user32.MonitorFromWindow.argtypes = [wintypes.HWND, wintypes.DWORD]
        user32.MonitorFromWindow.restype = wintypes.HANDLE
        user32.GetMonitorInfoW.argtypes = [wintypes.HANDLE, ctypes.POINTER(_MonitorInfo)]
        user32.GetMonitorInfoW.restype = wintypes.BOOL
        user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT]
        user32.SetWindowPos.restype = wintypes.BOOL

        monitor = user32.MonitorFromWindow(hwnd, 2)  # MONITOR_DEFAULTTONEAREST
        info = _MonitorInfo()
        info.cbSize = ctypes.sizeof(_MonitorInfo)
        if not monitor or not user32.GetMonitorInfoW(monitor, ctypes.byref(info)):
            raise RuntimeError("Không xác định được vùng hiển thị của màn hình để đặt kích thước Zalo.")

        area = info.rcWork
        area_width = area.right - area.left
        area_height = area.bottom - area.top
        if area_width < 420 or area_height < 360:
            raise RuntimeError("Vùng làm việc của màn hình quá nhỏ để tự động thao tác Zalo.")

        if user32.IsZoomed(hwnd):
            user32.ShowWindow(hwnd, 9)  # SW_RESTORE; leave maximized mode before resizing.
        width = min(1200, area_width - 24)
        height = min(780, area_height - 24)
        x = area.left + (area_width - width) // 2
        y = area.top + (area_height - height) // 2
        flags = 0x0004 | 0x0010  # SWP_NOZORDER | SWP_NOACTIVATE
        if not user32.SetWindowPos(hwnd, None, x, y, width, height, flags):
            current = wintypes.RECT()
            if user32.GetWindowRect(hwnd, ctypes.byref(current)):
                current_width = current.right - current.left
                current_height = current.bottom - current.top
                already_usable = (
                    not user32.IsIconic(hwnd)
                    and not user32.IsZoomed(hwnd)
                    and current_width == width
                    and current_height == height
                    and current.left >= area.left
                    and current.top >= area.top
                    and current.right <= area.right
                    and current.bottom <= area.bottom
                )
                if already_usable:
                    return
            raise RuntimeError("Không thể đưa cửa sổ Zalo về kích thước thao tác chuẩn.")
        time.sleep(0.15)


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
    if width < 420 or height < 360:
        raise RuntimeError("Cửa sổ Zalo quá nhỏ. Phóng to cửa sổ rồi thử lại.")

    point = wintypes.POINT(int(width * 0.17), int(height * 0.075))
    if not user32.ClientToScreen(hwnd, ctypes.byref(point)):
        raise RuntimeError("Không xác định được vị trí ô tìm kiếm Zalo.")
    if not user32.SetCursorPos(point.x, point.y):
        raise RuntimeError("Không thể đưa con trỏ vào ô tìm kiếm Zalo.")
    user32.mouse_event(0x0002, 0, 0, 0, 0)
    user32.mouse_event(0x0004, 0, 0, 0, 0)


def _tesseract_locations() -> list[Path]:
    candidates: list[Path] = []
    for variable in ("STEM_TESSERACT_PATH", "STEM_TESSERACT_HOME"):
        configured = os.environ.get(variable, "").strip()
        if configured:
            configured_path = Path(configured)
            candidates.append(configured_path / "tesseract.exe" if configured_path.is_dir() else configured_path)

    executable_dir = Path(sys.executable).resolve().parent
    candidates.extend((
        executable_dir / "tesseract" / "tesseract.exe",
        executable_dir / "tesseract.exe",
        Path(__file__).resolve().parent / "tesseract" / "tesseract.exe",
        Path(__file__).resolve().parents[2] / "build" / "tesseract" / "tesseract.exe",
    ))
    path_executable = shutil.which("tesseract")
    if path_executable:
        candidates.append(Path(path_executable))
    for variable in ("ProgramFiles", "ProgramFiles(x86)"):
        root = os.environ.get(variable)
        if root:
            candidates.append(Path(root) / "Tesseract-OCR" / "tesseract.exe")
    return list(dict.fromkeys(candidate for candidate in candidates if candidate.is_file()))


def _find_tesseract() -> tuple[Path, Path, str]:
    for executable in _tesseract_locations():
        tessdata = executable.parent / "tessdata"
        if not tessdata.is_dir():
            continue
        if not (tessdata / "vie.traineddata").is_file():
            continue
        languages = "vie+eng" if (tessdata / "eng.traineddata").is_file() else "vie"
        return executable, tessdata, languages
    raise RuntimeError("Chưa có bộ OCR tiếng Việt của tool. Cần đóng gói Tesseract kèm vie.traineddata và eng.traineddata.")


def _enable_thread_per_monitor_dpi_awareness() -> None:
    """Make desktop pixels and input coordinates use the same DPI space."""
    user32 = _windows_user32()
    try:
        set_context = user32.SetThreadDpiAwarenessContext
        set_context.argtypes = [ctypes.c_void_p]
        set_context.restype = ctypes.c_void_p
        previous = set_context(ctypes.c_void_p(-4))  # DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2
    except AttributeError as error:
        raise RuntimeError("Windows không hỗ trợ căn DPI để nhận diện kết quả Zalo.") from error

    if previous:
        return

    try:
        get_context = user32.GetThreadDpiAwarenessContext
        get_context.restype = ctypes.c_void_p
        get_awareness = user32.GetAwarenessFromDpiAwarenessContext
        get_awareness.argtypes = [ctypes.c_void_p]
        get_awareness.restype = ctypes.c_int
        current = get_context()
        if current and get_awareness(current) == 2:
            return
    except AttributeError:
        pass
    raise RuntimeError("Không thể đồng bộ DPI Windows cho vùng chụp và tọa độ click.")


def _capture_zalo_client_bmp(hwnd, include_conversation: bool = False) -> tuple[bytes, int, int, int, int]:
    """Capture Zalo's search pane, or the full client area when verifying a chat."""
    _enable_thread_per_monitor_dpi_awareness()
    user32 = _windows_user32()
    rect = wintypes.RECT()
    if not user32.GetClientRect(hwnd, ctypes.byref(rect)):
        raise RuntimeError("Không đọc được kích thước cửa sổ Zalo để nhận diện.")
    width, height = rect.right - rect.left, rect.bottom - rect.top
    if width < 420 or height < 360:
        raise RuntimeError("Cửa sổ Zalo quá nhỏ để nhận diện kết quả. Hãy mở Zalo ở kích thước bình thường rồi thử lại.")
    if width * height > 24_000_000:
        raise RuntimeError("Cửa sổ Zalo lớn bất thường; tool dừng để tránh chụp ảnh quá lớn.")

    screen_origin = wintypes.POINT(0, 0)
    if not user32.ClientToScreen(hwnd, ctypes.byref(screen_origin)):
        raise RuntimeError("Không xác định được vị trí vùng Zalo trên màn hình.")
    # Exclude Zalo's fixed left navigation rail so OCR/click targets stay in
    # the search pane. The offset is returned with the image for screen mapping.
    crop_left = 0 if include_conversation else min(96, max(64, int(width * 0.08)))
    crop_width = width if include_conversation else min(width - crop_left, max(900, int(width * 0.55)))
    crop_top = 0 if include_conversation else int(height * 0.12)
    crop_height = height - crop_top

    class _BitmapInfoHeader(ctypes.Structure):
        _fields_ = [
            ("biSize", wintypes.DWORD), ("biWidth", ctypes.c_long), ("biHeight", ctypes.c_long),
            ("biPlanes", wintypes.WORD), ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
            ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", ctypes.c_long),
            ("biYPelsPerMeter", ctypes.c_long), ("biClrUsed", wintypes.DWORD), ("biClrImportant", wintypes.DWORD),
        ]

    class _RgbQuad(ctypes.Structure):
        _fields_ = [("rgbBlue", ctypes.c_ubyte), ("rgbGreen", ctypes.c_ubyte), ("rgbRed", ctypes.c_ubyte), ("rgbReserved", ctypes.c_ubyte)]

    class _BitmapInfo(ctypes.Structure):
        _fields_ = [("bmiHeader", _BitmapInfoHeader), ("bmiColors", _RgbQuad * 1)]

    info = _BitmapInfo()
    info.bmiHeader = _BitmapInfoHeader(
        ctypes.sizeof(_BitmapInfoHeader), width, -height, 1, 32, 0, width * height * 4, 0, 0, 0, 0
    )
    user32.GetDC.argtypes = [wintypes.HWND]
    user32.GetDC.restype = wintypes.HDC
    user32.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
    user32.ReleaseDC.restype = ctypes.c_int
    gdi32 = ctypes.windll.gdi32
    gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
    gdi32.CreateCompatibleDC.restype = wintypes.HDC
    gdi32.CreateDIBSection.argtypes = [wintypes.HDC, ctypes.POINTER(_BitmapInfo), wintypes.UINT, ctypes.POINTER(ctypes.c_void_p), wintypes.HANDLE, wintypes.DWORD]
    gdi32.CreateDIBSection.restype = wintypes.HBITMAP
    gdi32.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
    gdi32.SelectObject.restype = wintypes.HGDIOBJ
    gdi32.BitBlt.argtypes = [wintypes.HDC, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.HDC, ctypes.c_int, ctypes.c_int, wintypes.DWORD]
    gdi32.BitBlt.restype = wintypes.BOOL
    gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
    gdi32.DeleteObject.restype = wintypes.BOOL
    gdi32.DeleteDC.argtypes = [wintypes.HDC]
    gdi32.DeleteDC.restype = wintypes.BOOL

    source_dc = user32.GetDC(None)
    if not source_dc:
        raise RuntimeError("Không thể chụp vùng kết quả Zalo.")
    memory_dc = None
    bitmap = None
    previous_bitmap = None
    try:
        memory_dc = gdi32.CreateCompatibleDC(source_dc)
        bits = ctypes.c_void_p()
        info.bmiHeader.biWidth = crop_width
        info.bmiHeader.biHeight = -crop_height
        info.bmiHeader.biSizeImage = crop_width * crop_height * 4
        bitmap = gdi32.CreateDIBSection(source_dc, ctypes.byref(info), 0, ctypes.byref(bits), None, 0)
        if not memory_dc or not bitmap or not bits.value:
            raise RuntimeError("Windows không tạo được vùng ảnh để nhận diện Zalo.")
        previous_bitmap = gdi32.SelectObject(memory_dc, bitmap)
        if not previous_bitmap or not gdi32.BitBlt(
            memory_dc, 0, 0, crop_width, crop_height,
            source_dc, screen_origin.x + crop_left, screen_origin.y + crop_top, 0x00CC0020,
        ):
            raise RuntimeError("Không chụp được nội dung cửa sổ Zalo.")
        bgra = ctypes.string_at(bits.value, crop_width * crop_height * 4)
    finally:
        if memory_dc and previous_bitmap:
            gdi32.SelectObject(memory_dc, previous_bitmap)
        if bitmap:
            gdi32.DeleteObject(bitmap)
        if memory_dc:
            gdi32.DeleteDC(memory_dc)
        user32.ReleaseDC(None, source_dc)

    image_size = len(bgra)
    file_header = struct.pack("<2sIHHI", b"BM", 54 + image_size, 0, 0, 54)
    bitmap_header = struct.pack("<IiiHHIIiiII", 40, crop_width, -crop_height, 1, 32, 0, image_size, 0, 0, 0, 0)
    return file_header + bitmap_header + bgra, crop_width, crop_height, screen_origin.x + crop_left, screen_origin.y + crop_top


def _normalize_group_ocr_text(value: str) -> str:
    value = unicodedata.normalize("NFC", value)
    return re.sub(r"\s+", " ", value).strip().casefold()


def _ocr_tsv_lines(tsv: str) -> list[dict]:
    grouped: dict[tuple[str, str, str, str], list[dict]] = {}
    reader = csv.DictReader(io.StringIO(tsv), delimiter="\t")
    for word in reader:
        if word.get("level") != "5" or not word.get("text", "").strip():
            continue
        try:
            confidence = float(word.get("conf", "-1"))
            left, top = int(word["left"]), int(word["top"])
            width, height = int(word["width"]), int(word["height"])
        except (KeyError, TypeError, ValueError):
            continue
        if confidence < 0 or width <= 0 or height <= 0:
            continue
        key = tuple(word.get(field, "") for field in ("page_num", "block_num", "par_num", "line_num"))
        grouped.setdefault(key, []).append({"text": word["text"], "confidence": confidence, "left": left, "top": top, "right": left + width, "bottom": top + height})

    lines = []
    for words in grouped.values():
        words.sort(key=lambda item: item["left"])
        lines.append({
            "text": " ".join(item["text"] for item in words),
            "confidence": sum(item["confidence"] for item in words) / len(words),
            "min_confidence": min(item["confidence"] for item in words),
            "left": min(item["left"] for item in words),
            "top": min(item["top"] for item in words),
            "right": max(item["right"] for item in words),
            "bottom": max(item["bottom"] for item in words),
        })
    return sorted(lines, key=lambda item: (item["top"], item["left"]))


def _open_exact_zalo_search_result(hwnd, group_name: str) -> dict:
    """Use one OCR pass to find an exact match or the sole contact result."""
    try:
        executable, tessdata, languages = _find_tesseract()
        _ensure_zalo_foreground(hwnd)
        bmp, client_width, client_height, screen_x, screen_y = _capture_zalo_client_bmp(hwnd)
        client_rect = wintypes.RECT()
        user32 = _windows_user32()
        if not user32.GetClientRect(hwnd, ctypes.byref(client_rect)):
            return {"state": "unavailable", "detail": "Không đọc được chiều rộng vùng kết quả Zalo."}
        window_width = client_rect.right - client_rect.left
        sidebar_offset = min(96, max(64, int(window_width * 0.08)))
        # In Zalo's fixed layout, search results occupy the left pane. Do not
        # let OCR text from the conversation on the right become a click target.
        pane_right = max(0, int(window_width * 0.40) - sidebar_offset)
        result = subprocess.run(
            [str(executable), "-", "stdout", "--tessdata-dir", str(tessdata), "-l", languages, "--psm", "11", "tsv"],
            input=bmp,
            capture_output=True,
            timeout=5,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if result.returncode != 0:
            return {"state": "unavailable", "detail": "OCR không đọc được danh sách kết quả Zalo."}
        lines = _ocr_tsv_lines(result.stdout.decode("utf-8", errors="replace"))
        compact = lambda text: re.sub(r"\s+", "", text).casefold()
        contact_headings = [
            line for line in lines
            if re.fullmatch(r"(?:liênhệ|contacts)(?:\(?\d+\)?)?", compact(line["text"]))
        ]
        # Zalo repeats "Liên hệ" in the category tabs and above the actual
        # result list. Prefer the latter (which has a result count) so the tab
        # row cannot be mistaken for the beginning of the contact section.
        counted_contacts = [line for line in contact_headings if re.search(r"\d", compact(line["text"]))]
        contact_heading = min(counted_contacts, key=lambda line: line["top"]) if counted_contacts else max(contact_headings, key=lambda line: line["top"], default=None)
        if not contact_heading:
            return {"state": "unavailable", "detail": "OCR chưa nhận ra khu vực Liên hệ trong kết quả Zalo."}

        next_sections = [
            line for line in lines
            if line["top"] > contact_heading["top"]
            and re.fullmatch(r"(?:tinnhắn|messages|file)\(?\d+\)?", compact(line["text"]))
        ]
        contact_end = min((line["top"] for line in next_sections), default=int(client_height * 0.97))
        expected = _normalize_group_ocr_text(group_name)
        exact_matches = []
        for line in lines:
            center_x = (line["left"] + line["right"]) / 2
            if line["top"] <= contact_heading["bottom"] + 12 or line["top"] >= contact_end:
                continue
            if center_x > pane_right or line["confidence"] < 72 or line["min_confidence"] < 48:
                continue
            if _normalize_group_ocr_text(line["text"]) == expected:
                exact_matches.append(line)

        if len(exact_matches) == 0:
            # Zalo search sometimes renders a clear, single contact while OCR
            # splits or misreads the group's name (especially Vietnamese
            # diacritics). When Zalo itself reports exactly one contact, open
            # that row; ambiguity still stops for manual selection.
            count_match = re.fullmatch(r"(?:liênhệ|contacts)\(?([0-9]+)\)?", compact(contact_heading["text"]))
            if count_match and int(count_match.group(1)) == 1:
                row_lines = [
                    line for line in lines
                    if line["top"] > contact_heading["bottom"] + 12
                    and line["top"] < contact_end
                    and (line["left"] + line["right"]) / 2 <= pane_right
                    and line["confidence"] >= 15
                ]
                if row_lines:
                    row = min(row_lines, key=lambda line: (line["top"], line["left"]))
                    x, y = screen_x + row["left"], screen_y + row["top"]
                    width, height = row["right"] - row["left"], row["bottom"] - row["top"]
                    confirmation_text = row["text"]
                    return {
                        "state": "single-contact-result",
                        "x": x,
                        "y": y,
                        "width": width,
                        "height": height,
                        "contactCount": 1,
                        "confirmationText": confirmation_text,
                    }
                return {"state": "no-exact-match", "detail": "Zalo chỉ có một liên hệ nhưng OCR không xác định được khung dòng kết quả để bấm an toàn."}
            return {"state": "no-exact-match", "detail": "Không OCR thấy tên nhóm khớp chính xác trong mục Liên hệ."}
        if len(exact_matches) > 1:
            return {"state": "multiple-exact-matches", "count": len(exact_matches)}

        match = exact_matches[0]
        return {
            "state": "single-exact-match",
            "x": screen_x + match["left"],
            "y": screen_y + match["top"],
            "width": match["right"] - match["left"],
            "height": match["bottom"] - match["top"],
            "confirmationText": match["text"],
        }
    except subprocess.TimeoutExpired:
        return {"state": "unavailable", "detail": "OCR Zalo quá thời gian; tool dừng để tránh mở nhầm nhóm."}
    except (OSError, RuntimeError) as error:
        return {"state": "unavailable", "detail": str(error)}

def _click_zalo_search_result(hwnd, result: dict) -> None:
    """Open the exact contact row located by OCR."""
    user32 = _windows_user32()
    _ensure_zalo_foreground(hwnd)
    x = int(float(result["x"]) + float(result["width"]) / 2)
    y = int(float(result["y"]) + float(result["height"]) / 2)
    # Exact OCR matches open directly with one click. A truncated result
    # reaches this function as a sole-contact fallback; in Zalo that first
    # click can only select the contact card, so double-click to enter chat.
    click_count = 2 if result.get("state") == "single-contact-result" else 1
    for click_index in range(click_count):
        if not user32.SetCursorPos(x, y):
            raise RuntimeError("Không thể mở dòng kết quả Zalo duy nhất.")
        user32.mouse_event(0x0002, 0, 0, 0, 0)
        time.sleep(0.06)
        user32.mouse_event(0x0004, 0, 0, 0, 0)
        if click_index + 1 < click_count:
            time.sleep(0.14)
    # Let Zalo finish switching conversations before the next click targets
    # the composer. The old delay could be too short on a busy client.
    time.sleep(1.0)


def _search_zalo_windows(group_name: str):
    """Search once for the group name saved in the school profile."""
    hwnd = _find_zalo_window()
    _activate_zalo_window(hwnd)
    _set_zalo_fixed_size(hwnd)
    _activate_zalo_window(hwnd)
    time.sleep(0.25)
    _click_zalo_search(hwnd)
    time.sleep(0.15)
    _press_combo(0x11, 0x41, target_hwnd=hwnd)  # Ctrl+A in the search field
    _paste_unicode(group_name, target_hwnd=hwnd)
    # Give Zalo's local search a short moment to update after Ctrl+A + paste.
    time.sleep(1.1)
    return hwnd


def _paste_windows_draft_message(draft: dict, target_hwnd=None) -> None:
    """Paste the formatted message into the selected Zalo chat; never sends it."""
    hwnd = target_hwnd or _find_zalo_window()
    user32 = _windows_user32()
    _activate_zalo_window(hwnd)
    time.sleep(0.12)

    client = wintypes.RECT()
    if not user32.GetClientRect(hwnd, ctypes.byref(client)):
        raise RuntimeError("Không đọc được kích thước cửa sổ Zalo.")
    width, height = client.right - client.left, client.bottom - client.top
    # The row of chat tools sits roughly 8% above the client bottom. Clicking
    # there can activate transfer/attachment actions instead of the editor.
    # Aim near the bottom center of the message composer, below that toolbar.
    composer_bottom_inset = max(16, min(24, int(height * 0.025)))
    point = wintypes.POINT(int(width * 0.58), height - composer_bottom_inset)
    if not user32.ClientToScreen(hwnd, ctypes.byref(point)):
        raise RuntimeError("Không xác định được ô soạn tin nhắn Zalo.")
    _ensure_zalo_foreground(hwnd)
    if not user32.SetCursorPos(point.x, point.y):
        raise RuntimeError("Không thể đưa con trỏ vào ô soạn tin nhắn Zalo.")
    user32.mouse_event(0x0002, 0, 0, 0, 0)
    user32.mouse_event(0x0004, 0, 0, 0, 0)
    time.sleep(0.15)
    _paste_unicode(str(draft.get("message", "")), target_hwnd=hwnd)
    # Zalo reads rich HTML clipboard data asynchronously. Keep it available
    # until the editor has consumed the text, before image pasting replaces it.
    time.sleep(1.0)


def _paste_windows_draft_images(
    prepared_images: tuple[list[tuple[Path, str]], list[str], int],
    target_hwnd=None,
) -> tuple[int, int, list[str]]:
    """Paste prepared images sequentially after the message has been pasted."""
    image_files, image_failures, total_images = prepared_images
    hwnd = target_hwnd or _find_zalo_window()
    _activate_zalo_window(hwnd)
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


def _paste_result_payload(
    group_name: str,
    pasted_images: int,
    total_images: int,
    image_failures: list[str],
    ocr_status: str | None = None,
) -> dict:
    if total_images and image_failures:
        failed_summary = "; ".join(image_failures[:3])
        if len(image_failures) > 3:
            failed_summary += f"; và {len(image_failures) - 3} ảnh khác"
        message = f"Đã dán thông báo và {pasted_images}/{total_images} ảnh vào nhóm “{group_name}”; chưa gửi. Ảnh chưa dán được: {failed_summary}. Kiểm tra link và quyền chia sẻ Drive."
    elif total_images:
        message = f"Đã dán thông báo và {pasted_images} ảnh vào nhóm “{group_name}”; chưa gửi."
    else:
        message = f"Đã dán thông báo vào nhóm “{group_name}”; chưa gửi. Tuần này không có link ảnh."
    if ocr_status:
        message = f"{ocr_status} {message}"
    return {
        "ok": True,
        "message": message,
        "ocrStatus": ocr_status,
        "pastedImages": pasted_images,
        "totalImages": total_images,
        "imageWarnings": image_failures,
    }


PAGE = r'''<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>STEM Manager · Bản nháp Zalo</title>
<style>
:root{font-family:Segoe UI,Arial,sans-serif;color:#182230;background:#f4f6f9}*{box-sizing:border-box}body{margin:0}.top{background:#a90012;color:#fff;padding:15px max(20px,calc((100vw - 1040px)/2));font-weight:700}.wrap{max-width:1040px;margin:24px auto;padding:0 16px}.grid{display:grid;grid-template-columns:245px minmax(0,1fr);gap:18px}.panel{background:#fff;border:1px solid #dfe4eb;border-radius:12px;box-shadow:0 2px 7px #15243b0d;padding:18px}.queue{display:flex;flex-direction:column;gap:7px}.draft-btn{border:1px solid #e2e7ee;background:#fff;text-align:left;padding:10px;border-radius:8px;cursor:pointer;color:#243247}.draft-btn.active{border-color:#c41224;background:#fff6f6}.muted{color:#68768b;font-size:13px}.tag{display:inline-block;background:#fff0f1;color:#a90012;border-radius:20px;padding:5px 9px;font-size:12px;font-weight:600}h1{font-size:21px;margin:0 0 5px}h2{font-size:15px;margin:18px 0 8px}label{display:block;font-size:13px;font-weight:600;margin:14px 0 6px}input,textarea{font:inherit;width:100%;border:1px solid #d9e0e8;border-radius:8px;padding:10px;color:#172235;background:#fff}textarea{min-height:230px;resize:vertical;line-height:1.5}.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}button,.linkbtn{font:inherit;border:0;border-radius:8px;padding:10px 14px;background:#b10b1d;color:#fff;text-decoration:none;cursor:pointer;font-weight:600}.secondary{background:#fff;color:#26364c;border:1px solid #d5dce5}.lesson{padding:10px 0;border-top:1px solid #edf0f4}.lesson:first-child{border-top:0}.lesson-title{font-weight:600}.note{color:#ad1525;font-style:italic;margin-top:4px;font-size:13px}.media a{font-size:13px;color:#075db5;margin-right:12px}.empty{padding:20px;border:1px dashed #cbd4df;border-radius:8px;color:#67758a}.status{min-height:20px;margin-top:9px;color:#a20d1d;font-size:13px}.hint{background:#f7f8fa;border-radius:8px;padding:11px;color:#59677a;font-size:13px;line-height:1.5;margin-top:14px}@media(max-width:700px){.grid{grid-template-columns:1fr}.queue{max-height:190px;overflow:auto}}
</style></head><body><header class="top">STEM Manager <span style="font-weight:400">· Bản nháp Zalo</span></header>
<main class="wrap"><div class="grid"><aside class="panel"><h2 style="margin-top:0">Bản nháp đã nhận</h2><div id="queue" class="queue"></div><p id="queue-empty" class="muted">Chưa có bản nháp nào trên máy này.</p><p class="muted" style="margin-top:14px">Tool lưu tối đa 100 bản nháp gần nhất trên máy này, kể cả khi khởi động lại.</p></aside>
<section class="panel"><div id="draft-empty" class="empty">Chọn một bản nháp để xem nội dung. Hãy gửi bản nháp từ màn hình báo bài trên website.</div><div id="draft" hidden>
<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap"><div><h1 id="school"></h1><div id="meta" class="muted"></div></div><span id="service" class="tag"></span></div>
<h2>Nhóm Zalo nhận thông báo</h2><div id="group" class="hint" style="margin-top:0"></div><div class="actions"><button id="open-zalo">Tự tìm nhóm và dán</button><button id="confirm-group" class="secondary" hidden>Tôi đã chọn đúng nhóm · dán nội dung</button></div>
<label for="message">Nội dung bản nháp · có thể chỉnh trước khi sao chép</label><textarea id="message"></textarea><div class="actions"><button id="copy-message">Sao chép nội dung</button></div>
<h2>Bài học và hình ảnh</h2><div id="lessons"></div><div id="tool-hint" class="hint">Nếu chỉ có một kết quả tên khớp chính xác hoặc OCR xác định được vị trí của liên hệ duy nhất, tool mở kết quả đó rồi dán nội dung vào ô soạn tin. Nếu có nhiều kết quả hoặc không xác định được vị trí dòng, tool dừng để bạn chọn thủ công. Tool không tự gửi tin.</div><div id="status" class="status" role="status"></div></div></section></div></main>
<script>
const $=id=>document.getElementById(id);let current=null;let queueItems=[];
function safeUrl(value){try{const u=new URL(value);return u.protocol==='https:'?u.href:null}catch{return null}}
function setStatus(text){$('status').textContent=text}
function renderQueue(){const root=$('queue');root.replaceChildren();$('queue-empty').hidden=queueItems.length>0;for(const d of queueItems){const b=document.createElement('button');b.className='draft-btn'+(current&&current.id===d.id?' active':'');const service=d.service==='stem'?'STEM':d.service==='digital'?'Công dân số':'Chưa rõ chương trình';b.textContent=`${d.school?.name||'Trường'} · ${service} · ${d.week?.label||''}`;b.onclick=()=>selectDraft(d.id);root.appendChild(b)}}
function renderLessons(items){const root=$('lessons');root.replaceChildren();if(!items?.length){root.textContent='Không có chi tiết bài học.';return}for(const item of items){const box=document.createElement('div');box.className='lesson';const title=document.createElement('div');title.className='lesson-title';title.textContent=`Khối ${item.grade}: ${item.title}${item.lessonNo?` (Bài ${item.lessonNo})`:''}`;box.appendChild(title);if(item.note){const note=document.createElement('div');note.className='note';note.textContent=`Lưu ý: ${item.note}`;box.appendChild(note)}const url=safeUrl(item.driveImageUrl||'');if(url){const media=document.createElement('div');media.className='media';const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noreferrer';a.textContent='Mở hình ảnh/Drive';media.appendChild(a);box.appendChild(media)}root.appendChild(box)}}
async function selectDraft(id){const r=await fetch('/api/drafts?id='+encodeURIComponent(id));const data=await r.json().catch(()=>({}));if(!r.ok){current=null;$('draft').hidden=true;$('draft-empty').hidden=false;$('draft-empty').textContent=data.error||'Không tải được bản nháp.';setStatus('Bản nháp này không còn khả dụng. Hãy tạo lại từ màn hình báo bài trên website.');return}current=data;$('draft-empty').hidden=true;$('draft').hidden=false;$('confirm-group').hidden=true;$('school').textContent=current.school?.name||'Trường';$('meta').textContent=(current.school?.code||'')+' · '+(current.program||'')+' · '+(current.academicYear||'')+' · '+(current.week?.label||'')+' · '+(current.week?.start||'')+' – '+(current.week?.end||'');const serviceLabel=current.service==='stem'?'STEM':'Công dân số';$('service').textContent=serviceLabel;$('group').textContent=current.zaloGroupName?.trim()||'Chưa có tên nhóm Zalo '+serviceLabel+' trong hồ sơ trường. Hãy cập nhật trường rồi tạo bản nháp mới.';$('message').value=current.message||'';renderLessons(current.lessons||[]);setStatus('');renderQueue()}async function load(){const r=await fetch('/api/drafts');if(!r.ok)throw new Error('Không tải được danh sách bản nháp.');queueItems=await r.json();renderQueue();const requested=new URLSearchParams(location.search).get('draft');if(requested){if(!queueItems.some(x=>x.id===requested)){current=null;$('draft').hidden=true;$('draft-empty').hidden=false;$('draft-empty').textContent='Không tìm thấy mã bản nháp này trên tool. Hãy tạo lại từ màn hình báo bài trên website.';setStatus('Link bản nháp không hợp lệ hoặc đã bị xóa. Tool sẽ không tự mở một bản nháp khác.');return}await selectDraft(requested)}else if(queueItems.length)await selectDraft(queueItems[0].id)}
$('copy-message').onclick=async()=>{try{await navigator.clipboard.writeText($('message').value);setStatus('Đã sao chép nội dung. Dán vào ô chat Zalo sau khi kiểm tra nhóm.')}catch{setStatus('Trình duyệt chặn sao chép. Hãy chọn nội dung rồi sao chép thủ công.')}};

$('open-zalo').onclick=async()=>{if(!current){setStatus('Không còn bản nháp để xử lý. Hãy tạo lại từ màn hình báo bài trên website.');return}if(!current.zaloGroupName?.trim()){setStatus('Bản nháp chưa có tên nhóm đã lưu trong hồ sơ trường. Hãy cập nhật trường rồi tạo bản nháp mới.');return}try{const r=await fetch('/api/prepare-in-zalo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({draftId:current.id,message:$('message').value})});const result=await r.json().catch(()=>({}));if(r.ok&&result.needsGroupSelection){$('confirm-group').hidden=false;setStatus(result.message||'Hãy chọn nhóm trong Zalo rồi xác nhận để dán.')}else setStatus(r.ok?(result.message||'Đã dán nội dung vào Zalo; chưa gửi.'):(result.error||'Không thể tìm nhóm trong Zalo Desktop (HTTP '+r.status+').'))}catch(error){setStatus('Không kết nối được tool Zalo Desktop: '+(error.message||error))}};$('confirm-group').onclick=async()=>{if(!current)return;$('confirm-group').disabled=true;try{const r=await fetch('/api/confirm-group-selection',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({draftId:current.id})});const result=await r.json().catch(()=>({}));setStatus(r.ok?(result.message||'Đã dán nội dung vào Zalo; chưa gửi.'):(result.error||`Không thể dán nội dung (HTTP ${r.status}).`));if(r.ok)$('confirm-group').hidden=true}catch(error){setStatus(`Không kết nối được tool Zalo Desktop: ${error.message||error}`)}finally{$('confirm-group').disabled=false}};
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
            self._json(200, {"ok": True, "platform": "windows"})
        elif path == "/api/drafts":
            draft_id = parse_qs(parsed.query).get("id", [None])[0]
            with drafts_lock:
                if draft_id:
                    draft = drafts.get(draft_id)
                    response = (200, dict(draft)) if draft else (404, {"error": "Không tìm thấy bản nháp đã lưu."})
                else:
                    response = (200, [{"id": key, "school": draft.get("school", {}), "service": draft.get("service", ""), "program": draft.get("program", ""), "week": draft.get("week", {})} for key, draft in reversed(list(drafts.items()))])
            self._json(*response)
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
                if "message" in body:
                    with drafts_lock:
                        if draft_id not in drafts:
                            self._json(404, {"error": "Bản nháp vừa hết hiệu lực. Hãy tạo lại từ màn hình báo bài trên website."})
                            return
                        updated_drafts = dict(drafts)
                        updated_drafts[draft_id] = draft
                        save_drafts(updated_drafts)
                        drafts.clear()
                        drafts.update(updated_drafts)
                service = str(draft.get("service", "")).strip().lower()
                payload_group = draft.get("zaloGroupName", "")
                if not isinstance(payload_group, str):
                    raise ValueError("Tên nhóm Zalo trong bản nháp không hợp lệ.")
                group_name = payload_group.strip()
                if len(group_name) > 300:
                    raise ValueError("Tên nhóm Zalo vượt quá 300 ký tự.")
                if not group_name:
                    service_label = "STEM" if service == "stem" else "Công dân số" if service == "digital" else "chương trình"
                    self._json(409, {"code": "SCHOOL_GROUP_NOT_SET", "error": f"Bản nháp chưa có tên nhóm Zalo {service_label} đã lưu trong hồ sơ trường. Hãy cập nhật trường rồi tạo bản nháp mới."})
                    return
                if os.name != "nt":
                    self._json(400, {"error": "Tool Zalo Desktop hiện chỉ hỗ trợ Windows."})
                    return
                hwnd = _timed_call("search-zalo", _search_zalo_windows, group_name)
                match_result = _timed_call("match-exact-group", _open_exact_zalo_search_result, hwnd, group_name)
                if match_result.get("state") in {"single-exact-match", "single-contact-result"}:
                    if match_result.get("state") == "single-exact-match":
                        ocr_status = f"[OCR] Đọc khớp tên nhóm “{match_result.get('confirmationText', group_name)}” và đã bấm kết quả khớp."
                    else:
                        recognized_row = str(match_result.get("confirmationText", "")).strip()
                        recognized_detail = f" OCR đọc được dòng “{recognized_row}”." if recognized_row else ""
                        ocr_status = (
                            f"[OCR] Không đọc khớp đủ tên nhóm “{group_name}”.{recognized_detail} "
                            "Zalo chỉ có một kết quả nên đã bấm kết quả đầu tiên."
                        )
                    _click_zalo_search_result(hwnd, match_result)
                    _timed_call("paste-message", _paste_windows_draft_message, draft, target_hwnd=hwnd)
                    prepared_images = _timed_call("prepare-images", _prepare_draft_images, draft_id, draft)
                    pasted_images, total_images, image_failures = _timed_call(
                        "paste-images", _paste_windows_draft_images, prepared_images, target_hwnd=hwnd
                    )
                    _remove_image_cache(draft_id)
                    self._json(200, _paste_result_payload(group_name, pasted_images, total_images, image_failures, ocr_status))
                    return

                now = time.time()
                with pending_group_selections_lock:
                    expired = [key for key, value in pending_group_selections.items() if now - value.get("createdAt", now) > GROUP_SELECTION_TTL_SECONDS]
                    for key in expired:
                        pending_group_selections.pop(key, None)
                        _remove_image_cache(key)
                    pending_group_selections[draft_id] = {"groupName": group_name, "createdAt": now}
                if match_result.get("state") == "multiple-exact-matches":
                    fallback_message = "Zalo có nhiều kết quả trùng tên nhóm. Tool chưa mở hay dán gì; hãy chọn đúng nhóm rồi xác nhận."
                elif match_result.get("state") == "no-exact-match":
                    fallback_message = f"OCR chưa đọc được nguyên dòng tên nhóm “{group_name}” trong vùng kết quả. Tool chưa mở hay dán gì; hãy để Zalo hiện kết quả đầy đủ rồi thử lại hoặc chọn đúng nhóm thủ công."
                else:
                    detail = match_result.get("detail", "OCR không đọc chắc được kết quả tìm kiếm.")
                    fallback_message = f"Tool chưa xác nhận được tên nhóm trong Zalo ({detail}); chưa mở hay dán gì. Hãy chọn đúng nhóm thủ công rồi xác nhận."
                self._json(200, {
                    "ok": True,
                    "needsGroupSelection": True,
                    "draftId": draft_id,
                    "groupName": group_name,
                    "message": fallback_message,
                })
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
                current_group = str(draft.get("zaloGroupName", "")).strip()
                if not current_group or current_group != pending.get("groupName"):
                    self._json(409, {"error": "Tên nhóm đã lưu trong hồ sơ trường thay đổi sau khi mở kết quả. Hãy tạo lại lượt dán để dùng cấu hình mới."})
                    return
                # This endpoint is an explicit user confirmation after manual selection;
                # unlike the automatic path, the user is the target-selection authority.
                _timed_call("paste-message", _paste_windows_draft_message, draft)
                prepared_images = _timed_call("prepare-images", _prepare_draft_images, draft_id, draft)
                pasted_images, total_images, image_failures = _timed_call(
                    "paste-images", _paste_windows_draft_images, prepared_images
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

def main() -> int:
    if os.name != "nt":
        _safe_print("Tool Zalo Desktop hiện chỉ hỗ trợ Windows.")
        return 2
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
    _safe_print("Tên nhóm được lấy từ hồ sơ trường; link bản nháp dùng để xem nội dung khi cần.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        _safe_print("Đã dừng tool bản nháp Zalo.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
