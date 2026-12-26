#!/usr/bin/env python3
"""Loopback-only synthetic catalogue for Android visual acceptance.
Not a production service. No real accounts, secrets, mutations or provider calls.
"""
import datetime as dt
import json
import struct
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

BASE = "http://127.0.0.1:3137"
SELLER_FLAG = Path("android-visual-qa/seller-tools-fixture.flag")
SIGNUP_FLAG = Path("android-visual-qa/mobile-signup-fixture.flag")
ASSET_DIR = Path(__file__).with_name("android-visual-assets")
EVENT_PHOTOS = {
    f"/fixtures/{name}": (ASSET_DIR / name).read_bytes()
    for name in ("city-culture-weekend.jpg", "creative-technology-conference.jpg", "art-day.jpg")
}
if len(set(EVENT_PHOTOS.values())) != 3 or not all(
    photo.startswith(b"\xff\xd8\xff") for photo in EVENT_PHOTOS.values()
):
    raise ValueError("Discovery fixtures require three distinct JPEG banners")
PRODUCT_PHOTO_ROUTES = {
    "visual-product": "/fixtures/shop-event-bag.jpg",
    "visual-long-product": "/fixtures/shop-accessories-case.jpg",
}
PRODUCT_PHOTOS = {
    route: (ASSET_DIR / route.rsplit("/", 1)[-1]).read_bytes()
    for route in PRODUCT_PHOTO_ROUTES.values()
}
if len(set(PRODUCT_PHOTOS.values())) != 2 or not all(
    photo.startswith(b"\xff\xd8\xff") for photo in PRODUCT_PHOTOS.values()
):
    raise ValueError("Shop fixtures require two distinct product JPEGs")
# Unique fixture URLs exercise the thumbnail strip without adding public listings.
EXTRA_PRODUCT_PHOTOS = [f"/fixtures/gallery-angle-{i}.jpg" for i in range(3, 8)]
for route, source in zip(EXTRA_PRODUCT_PHOTOS, [*EVENT_PHOTOS.values(), *PRODUCT_PHOTOS.values()]):
    PRODUCT_PHOTOS[route] = source
NOW = dt.datetime.now(dt.timezone.utc)
START = (NOW + dt.timedelta(days=14)).isoformat()
END = (NOW + dt.timedelta(days=14, hours=3)).isoformat()
ORG = {"id":"visual-org","name":"Visual QA Studio","slug":"visual-qa-studio"}
EVENT = {"id":"visual-event","slug":"visual-event","title":"City Culture Weekend",
         "summary":"An afternoon of music, art and community.","description":"Discover local creators, exhibitions and performances.",
         "coverImageUrl":"/fixtures/city-culture-weekend.jpg","startsAt":START,"endsAt":END,
         "city":"Accra","country":"GH","timezone":"Africa/Accra","mode":"PHYSICAL",
         "categorySlug":"culture","status":"PUBLISHED","visibility":"PUBLIC","org":ORG,
         "ticketTypes":[{"id":"visual-pass","eventId":"visual-event","name":"General admission",
                         "description":"Entry to the afternoon programme.","kind":"STANDARD",
                         "priceMinor":5000,"currency":"GHS","quota":100,"soldCount":15,"reservedCount":0,
                         "perBuyerLimit":5,"includesVirtualAccess":False,"active":True,"sortOrder":0}],
         "venue":{"id":"visual-venue","name":"Community Arts Centre","city":"Accra","address":"Synthetic fixture venue"},
         "agenda":[{"id":"visual-session-1","title":"Visual QA Community Design Session","startsAt":START,"endsAt":END,"speaker":"Visual QA Speaker","description":"Synthetic programme details for contrast testing."}],"contributors":[{"id":"visual-speaker","name":"Visual QA Speaker","role":"SPEAKER","topic":"Community design","bio":"Synthetic biography for visual testing."}],"programmes":[],"souvenirs":[],"updates":[],"gallery":[]}
LONG_EVENT={**EVENT,"id":"visual-long-event","slug":"visual-long-event","title":"International Creative Technology and Community Leadership Conference",
            "coverImageUrl":"/fixtures/creative-technology-conference.jpg"}
SHORT_EVENT={**EVENT,"id":"visual-short-event","slug":"visual-short-event","title":"Art Day","coverImageUrl":"/fixtures/art-day.jpg"}
HOME = {"featured":[EVENT],"upcoming":[EVENT,LONG_EVENT,SHORT_EVENT],"liveNow":[],"categories":[{"id":"culture","slug":"culture","name":"Culture"}],
        "sponsored":[],"stats":{"upcomingEvents":3,"organizers":1,"liveNow":0}}
DETAIL = {"event":EVENT,"stats":{"followers":4,"going":15,"comments":0},
          "mine":{"saved":False,"going":False,"following":False},"canManage":False}

STORE={"id":"visual-store","slug":"visual-boutique","name":"Visual QA Boutique","tagline":"Style for every occasion","category":"Fashion","logoUrl":BASE+"/fixtures/cover.png","coverUrl":BASE+"/fixtures/cover.png","country":"GH","city":"Accra","verificationState":"UNVERIFIED","productCount":2,"status":"ACTIVE","description":"Synthetic visual QA storefront"}

PRODUCTS=[
    {"id":"visual-product","slug":"event-bag","name":"Visual QA Event Bag","shortDesc":"Conference bag","description":"Synthetic catalogue product","brand":None,"category":"Accessories","productKind":"GOODS","specifications":{},"images":["/fixtures/cover.png"],"status":"ACTIVE","variants":[{"id":"visual-variant","sku":"QA-BAG","title":"Standard","priceMinor":4500,"currency":"GHS","active":True,"available":8}]},
    {"id":"visual-long-product","slug":"long-product","name":"Visual QA Professional Lightweight Conference Accessories Bag","shortDesc":"Professional bag","description":"Synthetic long-title product with a full technical description.","brand":"Visual QA Brand","category":"Technology","productKind":"GOODS","specifications":{"Material":"Recycled polyester","Dimensions":"32 × 22 cm"},"images":[PRODUCT_PHOTO_ROUTES["visual-long-product"],"/fixtures/cover.png",*EXTRA_PRODUCT_PHOTOS],"status":"ACTIVE","variants":[{"id":"visual-long-variant","sku":"QA-LONG","title":"Standard","priceMinor":6900,"currency":"GHS","active":True,"available":5}]},
]
STORE_TWO={**STORE,"id":"visual-store-two","slug":"visual-crafts","name":"Visual QA Crafts","category":"Arts and crafts","productCount":1}
OTHER_PRODUCT={**PRODUCTS[0],"id":"visual-other-product","slug":"craft-bag","name":"Visual QA Craft Bag","variants":[{**PRODUCTS[0]["variants"][0],"id":"visual-other-variant","sku":"QA-CRAFT"}]}

def png():
    """Deterministic geometric sample poster, no external imagery."""
    w,h=640,360
    rows=[]
    for y in range(h):
        row=bytearray([0])
        for x in range(w):
            if (x-460)**2+(y-90)**2<85**2:
                rgb=(232,184,100)
            elif y>220 and x>140+(y-220)//2 and x<520:
                rgb=(29,113,110)
            else:
                rgb=(15+x*24//w,58+y*36//h,70+x*30//w)
            row.extend(rgb)
        rows.append(bytes(row))
    def chunk(kind,data):
        return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data)&0xffffffff)
    return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(b"".join(rows)))+chunk(b"IEND",b"")

POSTER=png()

def marketplace_catalogue(raw_query):
    query=raw_query.strip().lower()
    return {"items":[{"storeSlug":STORE["slug"],"storeName":STORE["name"],"product":{
        "id":row["id"],"name":row["name"],"images":[PRODUCT_PHOTO_ROUTES[row["id"]]],
        "variants":[{key:v[key] for key in ("priceMinor","currency","active")} for v in row["variants"] if v["active"]],
    }} for row in PRODUCTS if any(query in value.lower() for value in (row["name"],row["category"],STORE["name"]))],
        "nextCursor":None}

class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        parsed=urlsplit(self.path)
        route=parsed.path
        # The runner controls a local file, not a network endpoint. The
        # dedicated visual APK has no production API or credentials.
        seller=SELLER_FLAG.is_file()
        store={**STORE,"status":"DRAFT"} if seller else STORE
        user={"id":"visual-qa-seller","displayName":"Visual QA Owner",
              "email":"seller@example.invalid","emailVerifiedAt":NOW.isoformat()} if seller else None
        routes={
            "/api/v1/auth/me":{"user":user,"memberships":[]},
            "/api/v1/auth/signup-options":{"mobileSignup":SIGNUP_FLAG.is_file()},
            "/api/v1/discovery/home":HOME,
            "/api/v1/discovery/products":{"items":[{"storeSlug":STORE["slug"],"storeName":STORE["name"],"product":{"id":"visual-product","name":"Visual QA Event Bag","images":["/fixtures/cover.png"],"variants":[{"priceMinor":4500,"currency":"GHS","active":True}]}},{"storeSlug":STORE["slug"],"storeName":"Visual QA Longer Independent Accessories Store","product":{"id":"visual-long-product","name":"Visual QA Professional Lightweight Conference Accessories Bag","images":[],"variants":[{"priceMinor":6900,"currency":"GHS","active":True}]}}]},
            "/api/v1/discovery/reels":{"clips":[]},
            "/api/v1/service-providers/discover":{"items":[{"id":"visual-provider","displayName":"Visual QA Photography","category":"PHOTOGRAPHY","community":"Accra"},{"id":"visual-provider-long","displayName":"Visual QA Professional Event Equipment and Production Services","category":"EVENT_EQUIPMENT","community":"Kumasi Metropolitan Community"}],"categories":[]},
            "/api/v1/discovery/locations":{"countries":[{"code":"GH","count":1}]},
            "/api/v1/events":{"items":[EVENT],"total":1,"page":1,"pageSize":12},
            "/api/v1/events/visual-event":DETAIL,
            "/api/v1/events/visual-event/comments":{"items":[{"id":"visual-community-thread",
                "eventId":"visual-event","body":"Synthetic community discussion for visual QA.",
                "createdAt":NOW.isoformat(),"user":{"id":"visual-community-member","displayName":"Visual QA Member"},
                "children":[],"_count":{"children":0}}],"total":1,"page":1,"pageSize":12},
            "/api/v1/events/visual-event/polls":{"polls":[],"isOrg":False},
            "/api/v1/events/visual-event/questions":{"questions":[],"isOrg":False},
            "/api/v1/events/visual-event/meeting":{"enabled":True,"canManage":False,"meeting":{"id":"visual-meeting","title":"Visual fixture meeting","status":"SCHEDULED","mediaEngine":"sfu","screenShareEnabled":False}},
            "/api/v1/marketplace/catalogue":marketplace_catalogue(parse_qs(parsed.query).get("q",[""])[0]),
            "/api/v1/marketplace/stores":{"stores":[STORE,STORE_TWO],"checkoutEnabled":False},
            "/api/v1/marketplace/stores/visual-boutique":{"store":store,"products":PRODUCTS,"canManage":seller,"checkoutEnabled":False},
            "/api/v1/marketplace/stores/visual-crafts":{"store":STORE_TWO,"products":[OTHER_PRODUCT],"canManage":False,"checkoutEnabled":False},
            "/api/v1/marketplace/products/visual-product/model":{"model":None,"packet":None},
            "/api/v1/marketplace/products/visual-other-product/model":{"model":None,"packet":None},
            "/api/v1/marketplace/products/visual-long-product/model":{
                "model":{"revision":"fixture-static-model","status":"PUBLISHED","byteSize":256},
                **({"packet":{"meshes":[[{"positions":[0,0,1,-1,-1,-1,1,-1,-1,0,1,-1],"indices":[0,1,2,0,2,3,0,3,1,1,3,2],"baseColor":[1,1,1,1],"doubleSided":True,"texture":0,"uv":[0.5,0.5,0,0,1,0,0.5,1]}]],"nodes":[{"mesh":0,"children":[],"translation":[0,0,0],"rotation":[0,0,0,1]}],"roots":[0],"textures":[{"width":2,"height":2,"rgb":[255,0,0,0,0,255,255,0,0,0,0,255]}]}} if parse_qs(parsed.query).get("preview",[""])[0]=="1" else {})
            },
            "/api/v1/health":{"status":"fixture-only"}
        }
        if route=="/fixtures/cover.png":
            data=POSTER
            self.send_response(200)
            self.send_header("Content-Type","image/png")
        elif route in EVENT_PHOTOS or route in PRODUCT_PHOTOS:
            data=EVENT_PHOTOS[route] if route in EVENT_PHOTOS else PRODUCT_PHOTOS[route]
            self.send_response(200)
            self.send_header("Content-Type","image/jpeg")
        elif route in routes:
            data=json.dumps(routes[route]).encode()
            self.send_response(200)
            self.send_header("Content-Type","application/json")
        else:
            self.send_error(404)
            return
        self.send_header("Content-Length",str(len(data)))
        self.send_header("Cache-Control","no-store")
        self.end_headers()
        self.wfile.write(data)
    def do_POST(self):
        self.send_error(405,"Read-only visual fixture")
    do_PATCH=do_POST
    do_DELETE=do_POST

if __name__=="__main__":
    ThreadingHTTPServer(("127.0.0.1",3137),Fixture).serve_forever()
