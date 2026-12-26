"""Offline tests for the focused Android input and framebuffer detector."""
import unittest
import xml.etree.ElementTree as ET

from android_visual_input import editable_control, has_visible_dark_text


class InputEvidenceTest(unittest.TestCase):
    def test_prefers_stable_native_input_id_when_draft_is_not_exposed(self):
        tree = ET.fromstring("""<hierarchy><node text="SyntheticDraft" class="android.widget.TextView" />
            <node resource-id="com.example:id/community-composer" class="android.widget.EditText"
                  content-desc="Write a community message" focused="true" bounds="[1,1][150,50]" />
          </hierarchy>""")
        self.assertEqual(editable_control(tree, "community-composer").get("focused"), "true")
        self.assertIsNone(editable_control(tree, "community-reply"))

    def test_requires_changed_bright_glyphs_over_dark_fill(self):
        dark, bright, light = b"\x13\x24\x2b", b"\xf2\xf7\xf8", b"\xf8\xfa\xfb"
        before = [dark] * 1000
        self.assertTrue(has_visible_dark_text(before, [bright] * 40 + before[40:]))
        self.assertFalse(has_visible_dark_text(before, before))
        self.assertFalse(has_visible_dark_text(before, [light] * 980 + [bright] * 20))
        self.assertFalse(has_visible_dark_text(before, [bright] * 2 + before[2:]))
        self.assertFalse(has_visible_dark_text(before, before[:-1]))


if __name__ == "__main__":
    unittest.main()
