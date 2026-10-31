"""macOS UI automation for the local STEM Manager Zalo companion."""
from __future__ import annotations

import subprocess
import time
from pathlib import Path


def _quote_applescript(value: str) -> str:
    clean = value.replace("\\", "\\\\").replace('"', '\\"').replace("\r", " ").replace("\n", " ")
    return '"' + clean + '"'


def _run_osascript(script: str, timeout: int = 20) -> str:
    executable = Path("/usr/bin/osascript")
    if not executable.is_file():
        raise RuntimeError("Không tìm thấy osascript trên macOS.")
    try:
        result = subprocess.run(
            [str(executable), "-e", script],
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=timeout,
        )
    except subprocess.TimeoutExpired as error:
        raise RuntimeError("Thao tác với giao diện Zalo trên macOS quá thời gian chờ.") from error
    if result.returncode == 0:
        return result.stdout.strip()
    detail = (result.stderr or result.stdout or "").strip()
    if "-128" in detail:
        return "button returned:Hủy"
    if "-1743" in detail or "not allowed to send Apple events" in detail.lower() or "not authorized" in detail.lower():
        raise RuntimeError(
            "macOS chưa cấp quyền điều khiển giao diện. Mở System Settings > Privacy & Security > Accessibility, "
            "cho phép STEM Manager Tool Zalo; trong Automation, cho phép điều khiển System Events rồi thử lại."
        )
    if "Application isn't running" in detail or "application not found" in detail.lower():
        raise RuntimeError("Không tìm thấy ứng dụng Zalo trên Mac. Hãy cài, mở và đăng nhập Zalo for Mac trước.")
    raise RuntimeError(f"Không điều khiển được Zalo trên macOS: {detail or 'AppleScript thất bại.'}")


def _activate_and_select_group(group_name: str) -> tuple[str, tuple[int, int, int, int]]:
    quoted_group = _quote_applescript(group_name)
    script = f"""tell application "Zalo" to activate
delay 0.4
tell application "System Events"
  tell process "Zalo"
    set frontmost to true
    if not (exists front window) then error "Không có cửa sổ Zalo đang mở."
    set winPosition to position of front window
    set winSize to size of front window
    set wx to item 1 of winPosition
    set wy to item 2 of winPosition
    set ww to item 1 of winSize
    set wh to item 2 of winSize
    if ww < 600 or wh < 400 then error "Cửa sổ Zalo quá nhỏ. Hãy phóng to cửa sổ rồi thử lại."
    click at {{wx + (ww * 0.17), wy + (wh * 0.075)}}
    delay 0.15
    keystroke "a" using {{command down}}
    keystroke {quoted_group}
    delay 0.9
    -- Click the first search result. Never press Return, which could submit a message if focus changed.
    click at {{wx + (ww * 0.20), wy + (wh * 0.17)}}
    delay 0.8
    set windowTitle to name of front window
    return windowTitle & tab & (wx as text) & tab & (wy as text) & tab & (ww as text) & tab & (wh as text)
  end tell
end tell"""
    result = _run_osascript(script)
    parts = result.split("\t")
    if len(parts) != 5:
        raise RuntimeError("Không đọc được cửa sổ Zalo. Hãy cấp quyền Trợ năng cho ứng dụng rồi thử lại.")
    try:
        bounds = tuple(int(float(part)) for part in parts[1:])
    except ValueError as error:
        raise RuntimeError("Không xác định được vị trí cửa sổ Zalo trên màn hình.") from error
    return parts[0], bounds


def _confirm_group(group_name: str, window_title: str) -> None:
    if group_name.casefold() in window_title.casefold():
        return
    title = window_title or "macOS không cung cấp tên cửa sổ"
    message = (
        f"Tool đã chọn kết quả tìm kiếm trong Zalo. Hãy kiểm tra cửa sổ Zalo đang mở có đúng nhóm:\n\n"
        f"{group_name}\n\nTên cửa sổ hiện tại: {title}\n\nChỉ tiếp tục nếu bạn xác nhận đúng nhóm. Tool sẽ dán nhưng không gửi."
    )
    script = f"""display dialog {_quote_applescript(message)} buttons {{"Hủy", "Tiếp tục"}} default button "Hủy" with icon caution"""
    result = _run_osascript(script)
    if "Tiếp tục" not in result:
        raise RuntimeError("Đã hủy thao tác. Không dán nội dung vào Zalo.")


def _click_composer(bounds: tuple[int, int, int, int]) -> None:
    x, y, width, height = bounds
    px = int(x + width * 0.64)
    py = int(y + height - max(58, int(height * 0.085)))
    script = f"""tell application "Zalo" to activate
delay 0.2
tell application "System Events"
  tell process "Zalo"
    set frontmost to true
  end tell
  click at {{{px}, {py}}}
  delay 0.15
  tell process "Zalo" to keystroke "v" using {{command down}}
end tell"""
    _run_osascript(script)


def _copy_text(text: str) -> None:
    try:
        subprocess.run(["/usr/bin/pbcopy"], input=text, text=True, encoding="utf-8", timeout=8, check=True)
    except (OSError, subprocess.SubprocessError) as error:
        raise RuntimeError("Không sao chép được nội dung vào clipboard macOS.") from error


def _copy_image(image_path: Path) -> None:
    png_path = image_path
    if image_path.suffix.lower() != ".png":
        png_path = image_path.with_name(image_path.stem + "-mac.png")
        try:
            subprocess.run(
                ["/usr/bin/sips", "-s", "format", "png", str(image_path), "--out", str(png_path)],
                capture_output=True,
                text=True,
                encoding="utf-8",
                timeout=15,
                check=True,
            )
        except (OSError, subprocess.SubprocessError) as error:
            raise RuntimeError(f"Không chuyển được ảnh sang PNG để dán trên Mac: {error}") from error
    script = f"""set imageFile to POSIX file {_quote_applescript(str(png_path))}
set the clipboard to (read imageFile as {chr(0x00AB)}class PNGf{chr(0x00BB)})"""
    _run_osascript(script)


def prepare_zalo_macos(
    draft: dict,
    group_name: str,
    image_files: list[tuple[Path, str]],
    image_failures: list[str],
    total_images: int,
) -> tuple[int, int, list[str]]:
    """Search and select the mapped group, then stage text/images; never send."""
    window_title, bounds = _activate_and_select_group(group_name)
    _confirm_group(group_name, window_title)
    _copy_text(str(draft.get("message", "")))
    _click_composer(bounds)

    pasted_images = 0
    for image_path, label in image_files:
        try:
            _copy_image(image_path)
            _click_composer(bounds)
            pasted_images += 1
            time.sleep(0.35)
        except Exception as error:
            image_failures.append(f"{label}: {error}")
    return pasted_images, total_images, image_failures
