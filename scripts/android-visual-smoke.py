#!/usr/bin/env python3
"""Actual Android emulator screen capture and accessibility-tree smoke.

This checks a synthetic read-only visual fixture, not production API correctness,
device certification or final aesthetic approval.
"""
import pathlib
import re
import struct
import subprocess
import time
import xml.etree.ElementTree as ET

from android_visual_input import editable_control, has_visible_dark_text

PACKAGE="com.lightworld.ieventplux.visualqa"
OUT=pathlib.Path("android-visual-qa")
OUT.mkdir(exist_ok=True)

def adb(*args, timeout=40):
    return subprocess.check_output(["adb",*args],timeout=timeout)

def shell(*args):
    return adb("shell",*args).decode(errors="replace")

def tree():
    shell("uiautomator","dump","/sdcard/ieventplux-qa.xml")
    return ET.fromstring(adb("exec-out","cat","/sdcard/ieventplux-qa.xml"))

def bounds(node):
    values=list(map(int,re.findall(r"\d+",node.attrib.get("bounds",""))))
    if len(values)!=4 or values[2]<=values[0] or values[3]<=values[1]:
        return None
    return values

def find(root, label, contains=False):
    for node in root.iter("node"):
        vals=[node.attrib.get("text",""),node.attrib.get("content-desc","")]
        if any(label in value if contains else label==value for value in vals) and bounds(node):
            return node
    return None

INFRASTRUCTURE_ANRS = {
    "Pixel Launcher isn't responding": "launcher",
    "com.google.android.googlesdksetup isn't responding": "sdk-setup",
}

def recover_infrastructure_anr(root, recovered):
    title = next((n for n in root.iter("node") if n.get("package") == "android"
                  and n.get("resource-id") == "android:id/alertTitle"
                  and n.get("text", "").endswith(" isn't responding")), None)
    if title is None:
        return False
    name = INFRASTRUCTURE_ANRS.get(title.get("text"))
    if name is None:
        raise AssertionError("Unexpected Android ANR: " + title.get("text"))
    if name in recovered:
        raise AssertionError("Emulator infrastructure ANR repeated: " + name)
    close = next((n for n in root.iter("node") if n.get("package") == "android"
                  and n.get("resource-id") == "android:id/aerr_close"
                  and n.get("text") == "Close app" and bounds(n)), None)
    if close is None:
        raise AssertionError("Emulator infrastructure ANR missing dismiss action: " + name)
    capture_infrastructure_anr(root, name)
    tap(close)
    shell("am","start","-W","-n",PACKAGE+"/.MainActivity")
    recovered.add(name)
    return True

def wait(label, timeout=45, contains=False):
    deadline=time.monotonic()+timeout
    recovered=set()
    while time.monotonic()<deadline:
        try:
            root=tree()
            if recover_infrastructure_anr(root, recovered):
                continue
            node=find(root,label,contains)
            if node is not None:
                return node
        except (ET.ParseError,subprocess.SubprocessError):
            pass
        time.sleep(1)
    raise AssertionError("Missing visible native control: "+label)

def tap(node):
    x1,y1,x2,y2=bounds(node)
    shell("input","tap",str((x1+x2)//2),str((y1+y2)//2))

def capture(name, width, height):
    data=adb("exec-out","screencap","-p")
    if data[:8]!=b"\x89PNG\r\n\x1a\n":
        raise AssertionError("Invalid emulator screenshot")
    actual=struct.unpack(">II",data[16:24])
    if actual!=(width,height):
        raise AssertionError("Unexpected physical viewport "+str(actual))
    (OUT/(name+".png")).write_bytes(data)
    root=tree()
    (OUT/(name+".xml")).write_bytes(ET.tostring(root,encoding="utf-8"))
    return root

def within(node,w,h):
    x1,y1,x2,y2=bounds(node)
    if not (0<=x1<x2<=w and 0<=y1<y2<=h):
        raise AssertionError("Native element outside viewport: "+str(node.attrib))

def scroll_until(label,w,h,up=False):
    for _ in range(10):
        try:
            node=find(tree(),label,True)
            if node is not None:return node
        except (ET.ParseError,subprocess.SubprocessError):
            pass
        shell("input","swipe",str(w//2),str(int(h*(.34 if up else .76))),str(w//2),str(int(h*(.76 if up else .34))),"450")
        time.sleep(.5)
    raise AssertionError("Unable to find scrollable content: "+label)

def reference_card(title,w,h,up=False):
    # Lead feed and category rails share event titles. Only lead cards have
    # the ticket price in the accessibility label.
    return scroll_until("View featured event "+title+", ",w,h,up=up)

def launch():
    shell("am","force-stop",PACKAGE)
    # Explicit activity launch avoids monkey's extra launcher navigation.
    shell("am","start","-W","-n",PACKAGE+"/.MainActivity")
    # Recover only known emulator system dialogs. App ANRs remain fatal.
    recovered=set()
    while recover_infrastructure_anr(tree(), recovered):
        time.sleep(2)

def capture_infrastructure_anr(root, name):
    (OUT/(name+"-anr.xml")).write_bytes(ET.tostring(root,encoding="utf-8"))
    (OUT/(name+"-anr.png")).write_bytes(adb("exec-out","screencap","-p"))
    print("ANDROID_INFRASTRUCTURE_ANR "+name,flush=True)

def open_marketplace_stores(width,height):
    # Product catalogue is the default Shop tab; the explicit seller tab preserves browsing.
    tap(scroll_until("Browse storefronts",width,height,up=True))
    return scroll_until("Explore Visual QA Boutique storefront",width,height)

def marketplace_grid(width,height):
    search=wait("Search marketplace products")
    within(search,width,height)
    first=wait("View product Visual QA Event Bag")
    second=wait("View product Visual QA Professional Lightweight Conference Accessories Bag")
    within(first,width,height)
    within(second,width,height)
    a,b=bounds(first),bounds(second)
    if a[1]>height*.42 or b[1]>height*.42:
        raise AssertionError("Products must lead the Shop viewport: "+str((a,b)))
    if abs(a[1]-b[1])>8 or a[2]>b[0] or a[2]-a[0]>width*.57:
        raise AssertionError("Product cards are not side by side: "+str((a,b)))
    return search

def scenario(tag,width,height,font_scale):
    shell("wm","size",f"{width}x{height}")
    shell("wm","density","320")
    shell("settings","put","system","font_scale",str(font_scale))
    launch()
    search=wait("Search events")
    within(search,width,height)
    if bounds(search)[1]>height*.45:
        raise AssertionError("Search should be near the top of Discover")
    account=wait("Account")
    within(account,width,height)
    root=capture(tag+"-discover",width,height)
    assert find(root,"Search events") is not None
    within(reference_card("City Culture Weekend",width,height),width,height)
    if tag=="390dp-normal":
        for label in ["For you","All events","Today"]:
            within(wait(label),width,height)
        tap(wait("All events"))
        within(wait("Matching events"),width,height)
        tap(wait("For you"))
        within(wait("Search events"),width,height)
        capture(tag+"-discovery-first-navigation",width,height)
        print("ANDROID_DISCOVERY_FIRST_NAVIGATION_PASS",flush=True)
    if tag=="390dp-normal":
        for first,second in [("View product Visual QA Event Bag","View product Visual QA Professional Lightweight Conference Accessories Bag"),("Request quote from Visual QA Photography","Request quote from Visual QA Professional Event Equipment and Production Services")]:
            scroll_until(first,width,height)
            root=tree()
            a,b=find(root,first),find(root,second)
            if a is None or b is None:raise AssertionError("Mixed-length catalogue fixture not visible")
            x,y=bounds(a),bounds(b)
            if abs(x[1]-y[1])>2 or abs(x[3]-y[3])>2 or x[2]>y[0]:raise AssertionError("Catalogue peers misaligned: "+str((x,y)))
            within(wait("Search events"),width,height)
        print("ANDROID_CATALOGUE_CARD_GEOMETRY_PASS",flush=True)
    tap(wait("Account"))
    wait("Welcome back")
    wait("Password",contains=True)
    capture(tag+"-login",width,height)
    shell("input","keyevent","4")
    wait("Search events")
    # Scroll to the actual feature card (not a rotating hero shortcut).
    # Return from login can preserve the previous scroll offset.
    launch()
    wait("Search events")
    featured=reference_card("City Culture Weekend",width,height)
    within(wait("Search events"),width,height)
    if tag=="390dp-normal":
        a=bounds(featured)
        second=reference_card("International Creative Technology and Community Leadership Conference",width,height)
        b=bounds(second)
        if a[2]-a[0]<width*.80 or b[2]-b[0]<width*.80 or abs(a[0]-b[0])>4 or abs(a[2]-b[2])>4 or abs((a[3]-a[1])-(b[3]-b[1]))>4:
            raise AssertionError("Reference landscape cards must have equal widths and heights: "+str((a,b)))
        capture(tag+"-reference-feed",width,height)
        featured=reference_card("City Culture Weekend",width,height,up=True)
        print("ANDROID_REFERENCE_FEED_GEOMETRY_PASS",flush=True)
    tap(featured)
    wait("City Culture Weekend",contains=True)
    capture(tag+"-event",width,height)
    scroll_until("Tickets & entry",width,height)
    capture(tag+"-tickets",width,height)
    for label in ("Share event","Add to calendar"):
        scroll_until(label,width,height)
        # UIAutomator reports clipped bounds when a scrollable child is only
        # partly visible. Center the actual clickable button before measuring.
        control=None
        for _ in range(8):
            control=next((n for n in tree().iter('node') if n.get('content-desc')==label and n.get('clickable')=='true' and bounds(n)),None)
            if control is not None:
                x1,y1,x2,y2=bounds(control)
                if y2-y1>=88 and x2-x1>=88 and y1>=height*.20 and y2<=height*.76:
                    break
                # A button near the bottom needs a short upward swipe; a
                # button near the top needs the reverse. Never shrink the gate.
                down=(y1+y2)/2>height*.48
            else:
                down=True
            shell('input','swipe',str(width//2),str(int(height*(.65 if down else .42))),str(width//2),str(int(height*(.42 if down else .65))),'350')
            time.sleep(.5)
        else:
            raise AssertionError('Event action not fully visible at 44dp: '+label+' '+str(bounds(control) if control is not None else None))
        within(control,width,height)
    capture(tag+"-event-actions",width,height)
    print("ANDROID_EVENT_ACTION_BUTTONS_PASS",tag,flush=True)
    # Details retain the bottom tab bar. Return to discovery, then open the
    # fixture store and measure the actual rendered cover using its a11y bounds.
    within(wait("Shop"),width,height)
    tap(wait("Shop"))
    if tag=="390dp-normal":
        search=marketplace_grid(width,height)
        capture(tag+"-shop-products",width,height)
        tap(search)
        shell("input","text","Technology")
        shell("input","keyevent","4")
        wait("1 product")
        long_product=wait("View product Visual QA Professional Lightweight Conference Accessories Bag")
        assert find(tree(),"View product Visual QA Event Bag") is None,"Product search did not filter the catalogue"
        capture(tag+"-shop-search",width,height)
        tap(long_product)
        wait("Visual QA Boutique storefront cover")
        scroll_until("Product details",width,height)
        wait("0 items in total cart",contains=True)
        scroll_until("Show photo 5 of 7",width,height)
        first_strip=tree()
        for i in range(1,6):
            thumb=find(first_strip,f"Show photo {i} of 7")
            assert thumb is not None, f"Thumbnail {i} missing from initial five"
            within(thumb,width,height)
        assert find(first_strip,"Show photo 6 of 7") is None
        tap(wait("Next thumbnails"))
        wait("Show photo 6 of 7")
        tap(wait("Next thumbnails"))
        wait("Show photo 7 of 7")
        assert find(tree(),"Show photo 2 of 7") is None
        tap(wait("Previous thumbnails"))
        wait("Show photo 2 of 7")
        tap(wait("Next thumbnails"))
        tap(wait("Show photo 7 of 7"))
        capture(tag+"-product-thumbnail-strip",width,height)
        tap(scroll_until("Enlarge Visual QA Professional Lightweight Conference Accessories Bag photo",width,height,up=True))
        wait("Close product gallery")
        tap(wait("Zoom in"))
        wait("7 of 7 photos.",contains=True)
        capture(tag+"-product-gallery-zoom",width,height)
        tap(wait("Close product gallery"))
        tap(scroll_until("View 3D model",width,height))
        within(wait("Rotate right"),width,height)
        wait("Approximate low-poly surface texture preview",contains=True)
        capture(tag+"-product-3d-initial",width,height)
        from PIL import Image
        pixels=Image.open(OUT/(tag+"-product-3d-initial.png")).convert("RGB")
        red=blue=0
        for r,g,b in pixels.getdata():
            if r>60 and r>g+40 and r>b+40:red+=1
            if b>60 and b>g+40 and b>r+40:blue+=1
        assert red>100 and blue>100, "Native model must show both genuine sampled texture colours"
        print("ANDROID_NATIVE_TEXTURE_PIXELS_PASS",flush=True)
        tap(wait("Rotate right"))
        tap(wait("Zoom in"))
        capture(tag+"-product-3d-orbit",width,height)
        tap(wait("Reset view"))
        tap(wait("Back to photos"))
        print("ANDROID_NATIVE_PRODUCT_MODEL_ORBIT_PASS",flush=True)
        scroll_until("Product description",width,height)
        scroll_until("Product specifications",width,height)
        scroll_until("Recycled polyester",width,height)
        capture(tag+"-product-specifications",width,height)
        tap(scroll_until("Add to cart: Visual QA Professional Lightweight Conference Accessories Bag, Standard",width,height))
        wait("1 item in total cart",contains=True)
        shell("input","keyevent","4")
        tap(scroll_until("Clear marketplace search",width,height,up=True))
        tap(wait("View product Visual QA Event Bag"))
        wait("1 item in total cart",contains=True)
        tap(scroll_until("Add to cart: Visual QA Event Bag, Standard",width,height))
        wait("2 items in total cart",contains=True)
        shell("input","keyevent","4")
        wait("My cart, 2 items")
        tap(open_marketplace_stores(width,height))
        shell("input","keyevent","4")
        tap(wait("Explore Visual QA Crafts storefront"))
        wait("2 items in total cart",contains=True)
        tap(scroll_until("View product Visual QA Craft Bag",width,height))
        tap(scroll_until("Add to cart: Visual QA Craft Bag, Standard",width,height))
        wait("3 items in total cart",contains=True)
        capture(tag+"-cross-seller-cart",width,height)
        launch()
        tap(wait("Shop"))
        wait("My cart, 3 items")
        print("ANDROID_PRODUCT_GALLERY_AND_CART_PERSISTENCE_PASS",flush=True)
        print("ANDROID_SHOP_PRODUCT_SEARCH_AND_DETAIL_PASS",flush=True)
    tap(open_marketplace_stores(width,height))
    cover=wait("Visual QA Boutique storefront cover")
    within(cover,width,height)
    x1,y1,x2,y2=bounds(cover)
    if y2-y1>(x2-x1)*(0.82 if font_scale==1.0 else 1.05):
        raise AssertionError("Storefront cover is not compact: "+str(bounds(cover)))
    within(wait("Create"),width,height)
    capture(tag+"-storefront",width,height)
    if tag=="390dp-normal":
        catalogue_search=wait("Search store products")
        within(catalogue_search,width,height)
        if bounds(catalogue_search)[1]>height*.55:
            raise AssertionError("Buyer catalogue search must be visible in the initial storefront viewport")
        capture(tag+"-catalogue",width,height)
        print("ANDROID_COMPACT_STOREFRONT_PASS",flush=True)
        tap(scroll_until("Technology",width,height))
        scroll_until("View product Visual QA Professional Lightweight Conference Accessories Bag",width,height)
        capture(tag+"-catalogue-filter",width,height)
        print("ANDROID_REFERENCE_CATALOGUE_PASS",flush=True)
    # Exercise only the native camera diagnostic with the emulator's synthetic
    # camera; no meeting token, server media, recording or live upload.
    shell("pm","grant",PACKAGE,"android.permission.CAMERA")
    launch()
    tap(reference_card("City Culture Weekend",width,height))
    tap(scroll_until("Open this event's group meeting and device permissions",width,height))
    test_camera=scroll_until("Request native camera permission",width,height)
    tap(test_camera)
    preview=scroll_until("Local preview ready",width,height)
    within(preview,width,height)
    root=capture(tag+"-camera-preview",width,height)
    assert find(root,"Local preview ready",True) is not None, "Camera never reported ready or failed before capture"
    tap(scroll_until("Close local camera preview",width,height,up=True))
    # Closing the preview collapses its height and may leave the toggle
    # above the current scroll offset, especially at 320dp.
    try:
        within(scroll_until("Start local camera preview",width,height,up=True),width,height)
        root=capture(tag+"-camera-closed",width,height)
        assert find(root,"Local preview ready",True) is None, "Camera preview remained active after close"
        assert find(root,"Close local camera preview") is None, "Camera close control remained after close"
    except AssertionError:
        capture(tag+"-camera-close-failure",width,height)
        raise

    # Creator entry must remain visible in the bottom navigation and not hide
    # behind an external browser. All of these routes are anonymous/read-only.
    launch()
    create=wait("Create")
    within(create,width,height)
    tap(create)
    wait("What would you like to create?",contains=True)
    event_tile=scroll_until("Create an event",width,height)
    within(event_tile,width,height)
    capture(tag+"-create",width,height)
    store_tile=scroll_until("Create a store",width,height)
    within(store_tile,width,height)
    tap(store_tile)
    wait("Welcome back")
    register=scroll_until("Create an account",width,height)
    within(register,width,height)
    tap(register)
    wait("Full name",contains=True)
    capture(tag+"-register",width,height)
    # Trigger a validation error from the bottom of the page and ensure the
    # native dialog is visible without scrolling. Dismiss and retry same error.
    tap(scroll_until("Create account",width,height))
    wait("Something went wrong")
    capture(tag+"-validation-dialog",width,height)
    tap(wait("Close"))
    tap(scroll_until("Create account",width,height))
    wait("Something went wrong")
    tap(wait("Close"))

    # Dedicated verification route must work without a secret in the URI;
    # signed-out visitors are directed to authentication, not to a mutation.
    shell("am","start","-W","-a","android.intent.action.VIEW","-d","ieventpluxvisualqa://verify-email","-p",PACKAGE)
    gate=wait("Sign in to verify your email.",contains=True)
    within(gate,width,height)
    capture(tag+"-verify-email",width,height)
    tap(wait("Sign in"))
    wait("Welcome back")
    print("ANDROID_VISUAL_SMOKE_PASS",tag,flush=True)

def additional_viewport_scenario(tag,width,height):
    # Guest surface evidence only. Do not claim authenticated route acceptance.
    shell("wm","size",f"{width}x{height}")
    shell("wm","density","320")
    shell("settings","put","system","font_scale","1.0")
    launch()
    within(wait("Search events"),width,height)
    within(wait("Create"),width,height)
    capture(tag+"-discover",width,height)
    tap(wait("Shop"))
    marketplace_grid(width,height)
    capture(tag+"-shop-products",width,height)
    store=open_marketplace_stores(width,height)
    within(store,width,height)
    capture(tag+"-shop",width,height)
    if tag=="768dp-tablet":
        tap(store)
        cover=wait("Visual QA Boutique storefront cover")
        within(cover,width,height)
        x1,y1,x2,y2=bounds(cover)
        if y2-y1<360:
            raise AssertionError("Tablet storefront banner below 180dp: "+str(bounds(cover)))
        capture(tag+"-storefront-banner",width,height)
        print("ANDROID_TABLET_STOREFRONT_BANNER_PASS",bounds(cover),flush=True)
    tap(wait("Create"))
    wait("What would you like to create?",contains=True)
    capture(tag+"-create",width,height)
    shell("am","start","-W","-a","android.intent.action.VIEW","-d","ieventpluxvisualqa://personal-meetings","-p",PACKAGE)
    within(wait("Sign in to host or join a meeting"),width,height)
    capture(tag+"-meeting-guest-gate",width,height)
    print("ANDROID_ADDITIONAL_VIEWPORT_PASS",tag,flush=True)

def assert_surface_color(rgb,width,height):
    # Actual framebuffer, not a string assertion. Android screencap uses
    # RGBA_8888/RGBX_8888 with 12- or 16-byte header on the API 35 fixture.
    for _ in range(8):
        raw=adb("exec-out","screencap")
        w,h,fmt=struct.unpack("<III",raw[:12])
        header=len(raw)-w*h*4
        if (w,h)!=(width,height) or fmt not in (1,2) or header not in (12,16):
            raise AssertionError("Unsupported emulator framebuffer layout")
        points=range(header,len(raw)-3,128)
        matches=sum(raw[i:i+3]==rgb for i in points)
        if matches>=len(points)*.02:
            return
        time.sleep(1)
    raise AssertionError("Expected surface color not visible: "+rgb.hex())

def assert_dark_panel(label,width,height):
    node=scroll_until(label,width,height)
    x1,y1,x2,y2=bounds(node)
    # Sample the actual framebuffer around the section's text, not source CSS.
    # Allow light glyphs and small icons, but reject a white card behind them.
    raw=adb("exec-out","screencap")
    w,h,fmt=struct.unpack("<III",raw[:12])
    header=len(raw)-w*h*4
    if (w,h)!=(width,height) or fmt not in (1,2) or header not in (12,16):
        raise AssertionError("Unsupported framebuffer")
    colors=[raw[header+(y*w+x)*4:header+(y*w+x)*4+3] for y in range(max(100,y1),min(h-160,y2+48),4) for x in range(48,w-48,4)]
    if not colors:raise AssertionError("Empty panel sample: "+label)
    light=sum(min(p)>=225 for p in colors)/len(colors)
    dark=sum(p in (bytes.fromhex("13242b"),bytes.fromhex("0b151b")) for p in colors)/len(colors)
    if light>.16 or dark<.15:raise AssertionError("Dark panel contrast failed: "+label+" light="+str(light)+" dark="+str(dark))

def assert_dark_typed_input(label, test_id, draft, screenshot, width, height):
    # Use the semantic label to scroll/tap, then a stable Android resource ID.
    # UIAutomator may expose the label rather than the editable value.
    tap(scroll_until(label, width, height))

    def focused_field():
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            field = editable_control(tree(), test_id)
            if field is not None and field.get("focused") == "true" and bounds(field):
                within(field, width, height)
                return field
            time.sleep(.25)
        raise AssertionError("Native text field did not gain focus: " + label)

    def crop(field):
        raw = adb("exec-out", "screencap")
        w, h, fmt = struct.unpack("<III", raw[:12])
        header = len(raw) - w*h*4
        if (w, h) != (width, height) or fmt not in (1, 2) or header not in (12, 16):
            raise AssertionError("Unsupported input framebuffer")
        x1, y1, x2, y2 = bounds(field)
        return [raw[header+(y*w+x)*4:header+(y*w+x)*4+3]
                for y in range(y1+10, min(y2-8, y1+78))
                for x in range(x1+14, min(x2-12, x1+350))]

    before = crop(focused_field())
    shell("input", "text", draft)
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        if has_visible_dark_text(before, crop(focused_field())):
            capture(screenshot, width, height)
            shell("input", "keyevent", "4")
            return
        time.sleep(.25)
    raise AssertionError("Typed glyphs were not visible against the dark field: " + label)


def dark_appearance_scenario():
    width,height=780,1688
    shell("wm","size",f"{width}x{height}")
    shell("wm","density","320")
    shell("settings","put","system","font_scale","1.0")
    shell("cmd","uimode","night","yes")
    launch()
    wait("Search events")
    assert_surface_color(bytes.fromhex("0b151b"),width,height)
    capture("390dp-dark-discover",width,height)
    tap(reference_card("City Culture Weekend",width,height))
    for label,frame in [("No polls are available yet.","polls"),("Visual QA Speaker","speaker"),("Visual QA Community Design Session","agenda")]:
        assert_dark_panel(label,width,height)
        capture("390dp-dark-event-"+frame,width,height)
    tap(scroll_until("Open event community discussions and replies", width, height))
    assert_dark_typed_input("Write a community message", "community-composer", "VisualQAComposerText",
                            "390dp-dark-community-typed-composer", width, height)
    tap(scroll_until("Reply to Visual QA Member", width, height))
    assert_dark_typed_input("Write a reply", "community-reply", "VisualQAReplyText",
                            "390dp-dark-community-typed-reply", width, height)
    print("ANDROID_DARK_COMMUNITY_TYPING_CONTRAST_PASS", flush=True)
    launch()
    wait("Search events")
    tap(wait("Open advanced event filters"))
    within(wait("Discover filters"),width,height)
    within(wait("Close filters"),width,height)
    assert_surface_color(bytes.fromhex("13242b"),width,height)
    capture("390dp-dark-discovery-filters",width,height)
    tap(wait("Close filters"))
    wait("Search events")
    tap(wait("Create"))
    wait("What would you like to create?",contains=True)
    assert_surface_color(bytes.fromhex("0b151b"),width,height)
    capture("390dp-dark-create",width,height)
    # Verify the same global selection in another route, including two-column cards.
    tap(wait("Shop"))
    marketplace_grid(width,height)
    assert_surface_color(bytes.fromhex("0b151b"),width,height)
    capture("390dp-dark-shop-products",width,height)
    first=open_marketplace_stores(width,height)
    second=wait("Explore Visual QA Crafts storefront")
    a,b=bounds(first),bounds(second)
    if abs(a[1]-b[1])>8 or a[2]>b[0] or a[2]-a[0]>width*.57:
        raise AssertionError("Store cards are not side by side: "+str((a,b)))
    assert_surface_color(bytes.fromhex("0b151b"),width,height)
    capture("390dp-dark-shop",width,height)
    tap(wait("Switch to light theme"))
    wait("Switch to dark theme")
    assert_surface_color(bytes.fromhex("f5f7fa"),width,height)
    tap(wait("Create"))
    wait("What would you like to create?",contains=True)
    assert_surface_color(bytes.fromhex("f5f7fa"),width,height)
    tap(wait("Switch to dark theme"))
    wait("Switch to light theme")
    tap(wait("Shop"))
    open_marketplace_stores(width,height)
    assert_surface_color(bytes.fromhex("0b151b"),width,height)
    # Switch the system to light so persistence cannot pass merely by following the device.
    shell("cmd","uimode","night","no")
    launch()
    wait("Search events")
    wait("Switch to light theme")
    assert_surface_color(bytes.fromhex("0b151b"),width,height)
    # Restore the emulator system theme before ending the isolated test.
    print("ANDROID_HEADER_THEME_GRID_PASS",flush=True)
    print("ANDROID_DARK_APPEARANCE_PASS",flush=True)

def seller_tools_scenario():
    flag=OUT/"seller-tools-fixture.flag"
    flag.touch()
    try:
        width,height=640,1440
        shell("wm","size",f"{width}x{height}")
        shell("wm","density","320")
        shell("settings","put","system","font_scale","1.3")
        launch()
        wait("Search events")
        wait("Switch to light theme")  # The preceding appearance test saved dark mode.
        tap(wait("Shop"))
        tap(open_marketplace_stores(width,height))
        within(scroll_until("Seller tools",width,height),width,height)
        within(scroll_until("Add product",width,height),width,height)
        root=capture("320dp-dark-seller-tools",width,height)
        assert find(root,"Change store logo") is None, "Branding choices should start collapsed"
        tap(scroll_until("Store appearance",width,height))
        within(scroll_until("Change store logo",width,height),width,height)
        within(scroll_until("Change store banner",width,height),width,height)
        capture("320dp-dark-seller-appearance",width,height)
        tap(scroll_until("Publish store",width,height))
        within(wait("Publish store?"),width,height)
        tap(wait("Cancel"))  # Verify the prompt without publishing or making a request.
        tap(scroll_until("Add product",width,height,up=True))
        within(wait("New product"),width,height)
        print("ANDROID_SELLER_TOOLS_DRAFT_APPEARANCE_AND_NAVIGATION_PASS",flush=True)
    finally:
        flag.unlink(missing_ok=True)


def signup_entry_scenario():
    # Recreate the actual anonymous app navigation with both values from a
    # loopback fixture. No signup, OTP send or other POST is performed.
    flag=OUT/"mobile-signup-fixture.flag"
    width,height=780,1688
    shell("wm","size",f"{width}x{height}")
    shell("wm","density","320")
    shell("settings","put","system","font_scale","1.0")
    try:
        for enabled in (False, True):
            if enabled:
                flag.touch()
            else:
                flag.unlink(missing_ok=True)
            launch()
            tap(wait("Create"))
            wait("What would you like to create?",contains=True)
            tap(scroll_until("Create a store",width,height))
            wait("Welcome back")
            tap(scroll_until("Create an account",width,height))
            within(wait("Full name",contains=True),width,height)
            within(wait("Email only"),width,height)
            within(wait("Email address"),width,height)
            phone_choice=wait("Phone only")
            both_choice=wait("Both")
            if enabled:
                assert phone_choice.attrib.get("enabled")=="true", "Enabled phone-only signup cannot be selected"
                assert both_choice.attrib.get("enabled")=="true", "Enabled combined signup cannot be selected"
                tap(phone_choice)
                within(scroll_until("Mobile number",width,height),width,height)
                assert not find(tree(),"Email address"), "Phone only rendered a redundant email field"
                tap(scroll_until("Both",width,height,up=True))
                within(wait("Email address"),width,height)
                within(scroll_until("Mobile number",width,height),width,height)
                capture("390dp-signup-phone-on",width,height)
                tap(scroll_until("Email only",width,height,up=True))
                within(wait("Email address"),width,height)
                assert not find(tree(),"Mobile number"), "Returning to Email only left the phone field"
            else:
                assert phone_choice.attrib.get("enabled")=="false", "Unavailable phone-only signup must be disabled"
                assert both_choice.attrib.get("enabled")=="false", "Unavailable combined signup must be disabled"
                root=capture("390dp-signup-phone-off",width,height)
                assert not find(root,"Mobile number"), "Disabled phone signup exposed the phone field"
            print("ANDROID_SIGNUP_ENTRY_PHONE_"+("ON" if enabled else "OFF")+"_PASS",flush=True)
    finally:
        flag.unlink(missing_ok=True)


if __name__=="__main__":
    try:
        shell("cmd","uimode","night","no")
        signup_entry_scenario()
        scenario("320dp-normal",640,1440,1.0)
        scenario("390dp-normal",780,1688,1.0)
        scenario("390dp-large-text",780,1688,1.5)
        additional_viewport_scenario("360dp-normal",720,1600)
        additional_viewport_scenario("430dp-normal",860,1864)
        additional_viewport_scenario("768dp-tablet",1536,2048)
        dark_appearance_scenario()
        seller_tools_scenario()
    except Exception:
        try:
            (OUT/"failure.png").write_bytes(adb("exec-out","screencap","-p"))
            (OUT/"failure.xml").write_bytes(ET.tostring(tree(),encoding="utf-8"))
        except Exception:
            pass
        raise
    finally:
        shell("am","force-stop",PACKAGE)
        shell("cmd","uimode","night","no")
        shell("wm","size","reset")
        shell("wm","density","reset")
        shell("settings","put","system","font_scale","1.0")
