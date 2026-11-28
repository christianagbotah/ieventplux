"""Isolated CI browser-to-SFU media smoke. Never accepts a remote base URL."""
import os, time, json, urllib.request
from playwright.sync_api import sync_playwright
if os.environ.get('CI')!='true' or os.environ.get('IEVENTPLUX_ISOLATED_MEDIA_TEST')!='yes':
    raise SystemExit('CI-only synthetic media test')
BASE='http://127.0.0.1:17884'
def count():
    with urllib.request.urlopen(BASE+'/count',timeout=5) as response:
        return json.load(response)['count']
def wait_count(n):
    until=time.monotonic()+30
    while time.monotonic()<until:
        if count()==n:return
        time.sleep(0.5)
    raise AssertionError(f'SFU participant count did not reach {n}')
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--no-sandbox'])
    contexts=[];pages=[];signal_routes=[]
    def track_signal(ws):
        ws.connect_to_server()
        signal_routes.append(ws)
    try:
        for i in range(8):
            c=browser.new_context(permissions=['camera','microphone']);contexts.append(c);page=c.new_page();pages.append(page)
            if i==6:page.route_web_socket('ws://127.0.0.1:17880/**',track_signal)
            page.goto(BASE);page.wait_for_function('!!window.sfuFixture');page.evaluate('async ([id,publish])=>window.sfuFixture.connect(id,publish)',[f'qa-{i}',i<2])
        wait_count(8)
        for page in pages[2:]:
            page.wait_for_function('()=>{const s=window.sfuFixture.status();return s.connected&&s.remote===7&&s.videos>=2&&s.audios>=2}',timeout=45000)
        print('PASS 8 synthetic participants, 2 video and 2 audio subscriptions per receiving browser',flush=True)
        # Close one local SDK signaling socket; wait for the SDK to resume.
        assert signal_routes,'No signaling route was intercepted'
        signal_routes[-1].close(code=1011,reason='Synthetic signaling interruption')
        pages[6].wait_for_function('()=>{const s=window.sfuFixture.status();return s.connected&&s.reconnecting>0&&s.reconnected>0&&s.videos>=2&&s.audios>=2}',timeout=45000)
        wait_count(8)
        print('PASS SDK signaling interruption and reconnect with decoded media',flush=True)
        pages[7].evaluate('()=>window.sfuFixture.disconnect()');wait_count(7)
        pages[7].evaluate('()=>window.sfuFixture.connect("qa-7",false)');wait_count(8)
        pages[7].wait_for_function('()=>{const s=window.sfuFixture.status();return s.connected&&s.remote===7&&s.videos>=2&&s.audios>=2}',timeout=45000)
        print('PASS explicit disconnect, fresh scoped token and decoded media rejoin',flush=True)
        for page in reversed(pages):page.evaluate('()=>window.sfuFixture.disconnect()')
        wait_count(0)
        print('PASS all synthetic participants disconnected',flush=True)
    finally:
        for c in contexts:c.close()
        browser.close()
