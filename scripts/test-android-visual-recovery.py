import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET

spec = importlib.util.spec_from_file_location('smoke', pathlib.Path(__file__).with_name('android-visual-smoke.py'))
smoke = importlib.util.module_from_spec(spec)
with patch.object(pathlib.Path, 'mkdir'):
    spec.loader.exec_module(smoke)

def dialog(title, package='android'):
    root = ET.Element('hierarchy')
    for content, ident in ((title, 'alertTitle'), ('Close app', 'aerr_close')):
        ET.SubElement(root, 'node', text=content, package=package,
                      bounds='[1,1][100,100]', **{'resource-id': 'android:id/' + ident})
    return root

class RecoveryTests(unittest.TestCase):
    def test_late_sdk_setup_dialog_reopens_app_once(self):
        create = ET.fromstring('<hierarchy><node text="Create" bounds="[1,1][100,100]"/></hierarchy>')
        with patch.object(smoke, 'tree', side_effect=[dialog("com.google.android.googlesdksetup isn't responding"), create]), \
             patch.object(smoke, 'capture_infrastructure_anr'), patch.object(smoke, 'tap') as tap, \
             patch.object(smoke, 'shell') as shell:
            self.assertEqual(smoke.wait('Create').get('text'), 'Create')
            tap.assert_called_once()
            shell.assert_called_once_with('am','start','-W','-n',smoke.PACKAGE+'/.MainActivity')

    def test_repeated_dialog_does_not_turn_into_an_endless_retry(self):
        with patch.object(smoke, 'tree', return_value=dialog("Pixel Launcher isn't responding")), \
             patch.object(smoke, 'capture_infrastructure_anr'), patch.object(smoke, 'tap'), patch.object(smoke, 'shell'):
            with self.assertRaisesRegex(AssertionError, 'repeated'):
                smoke.wait('Create')

    def test_app_anr_and_spoofed_system_title_are_never_dismissed(self):
        with patch.object(smoke, 'tap') as tap:
            with self.assertRaisesRegex(AssertionError, 'Unexpected Android ANR'):
                smoke.recover_infrastructure_anr(dialog("iEventPlux isn't responding"), set())
            self.assertFalse(smoke.recover_infrastructure_anr(
                dialog("com.google.android.googlesdksetup isn't responding", smoke.PACKAGE), set()))
            tap.assert_not_called()

if __name__ == '__main__':
    unittest.main()
