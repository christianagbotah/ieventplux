#!/usr/bin/env python3
"""Exercise actual native Creator Studio and a synthetic, local-only camera."""
import importlib
import sys
import time

qa = importlib.import_module("android-visual-smoke")
WIDTH, HEIGHT = 780, 1688

def capture(name):
    return qa.capture("390dp-" + name, WIDTH, HEIGHT)

def go_to_studio():
    qa.launch()
    qa.tap(qa.wait("Account"))
    qa.tap(qa.scroll_until("Organizer Studio", WIDTH, HEIGHT))
    qa.wait("Creator Studio")
    qa.wait("Followers")

def ready_camera():
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        root = qa.tree()
        flip = qa.find(root, "Switch preview camera")
        if flip is not None and flip.attrib.get("enabled") == "true" and qa.find(root, "Local only. No recording or broadcast.") is not None:
            return flip
        time.sleep(.5)
    raise AssertionError("Local camera never became ready")

def studio(role):
    qa.shell("wm", "size", f"{WIDTH}x{HEIGHT}")
    qa.shell("wm", "density", "320")
    qa.shell("settings", "put", "system", "font_scale", "1.0")
    go_to_studio()
    if role == "EVENT_MANAGER":
        root = capture("studio-event-manager")
        assert qa.find(root, "RECORDED GROSS TICKET SALES") is None, "Restricted role rendered gross sales"
        assert qa.find(root, "Not earnings or an available balance.", True) is None
        print("ANDROID_STUDIO_FINANCE_ROLE_PASS", flush=True)
        return

    qa.within(qa.wait("RECORDED GROSS TICKET SALES"), WIDTH, HEIGHT)
    qa.wait("Not earnings or an available balance.", contains=True)
    capture("studio-owner")
    qa.shell("pm", "grant", qa.PACKAGE, "android.permission.CAMERA")
    qa.tap(qa.scroll_until("Frame camera", WIDTH, HEIGHT))
    qa.tap(qa.wait("Preview camera"))
    flip = ready_camera()
    qa.within(qa.wait("Close camera preview"), WIDTH, HEIGHT)
    capture("studio-local-camera")
    qa.tap(flip)
    ready_camera()
    qa.shell("input", "keyevent", "4")
    qa.wait("Frame camera")
    assert qa.find(qa.tree(), "Close camera preview") is None, "Back did not dismiss the camera modal"
    print("ANDROID_STUDIO_CAMERA_PASS", flush=True)

if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in {"OWNER", "EVENT_MANAGER"}:
        raise SystemExit("Expected fixture role OWNER or EVENT_MANAGER")
    try:
        studio(sys.argv[1])
    except Exception:
        try:
            capture("studio-failure-" + sys.argv[1].lower())
        except Exception:
            pass
        raise
    finally:
        qa.shell("am", "force-stop", qa.PACKAGE)
        qa.shell("wm", "size", "reset")
        qa.shell("wm", "density", "reset")
        qa.shell("settings", "put", "system", "font_scale", "1.0")
