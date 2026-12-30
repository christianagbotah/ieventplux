"""Generate original, unmistakably synthetic product illustrations for QA.
Not photography, not real brand assets. Pillow only; deterministic output.
"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from pathlib import Path
import json, sys
ROOT=Path(sys.argv[1]) if len(sys.argv)>1 else Path.cwd()
P=ROOT/'public/images/qa-catalogue-v2'
P.mkdir(parents=True,exist_ok=True)
S=512
STORES=[
 ('audio','Accra Sound & Lighting','Electronics','Accra'),
 ('travel','Coastline Carry Goods','Bags & Accessories','Tema'),
 ('wear','Kumasi Festival Apparel','Fashion & Clothing','Kumasi'),
 ('home','Harbour Home & Drinkware','Home & Kitchen','Takoradi'),
 ('decor','Golden Evening Decor','Events & Decor','Cape Coast'),
 ('stationery','Horizon Event Supplies','Gifts & Souvenirs','Ho'),
]
# id, store, name, category, colour, secondary, price pesewas, stock, description, specifications
PRODUCTS=[
 ('headphones','audio','Studio Wireless Headphones','Electronics','#2f405a','#b9cbdc',18500,18,'Over-ear wireless headphones with cushioned earcups and foldable headband.',{'Connectivity':'Bluetooth 5.3 / 3.5 mm','Battery':'30 hours (demo)','Weight':'245 g','Includes':'USB-C cable and pouch'}),
 ('ring-light','audio','12-inch Creator Ring Light','Electronics','#e9d5aa','#283e51',24500,7,'Dimmable LED creator light with adjustable phone holder and tripod.',{'Diameter':'12 in','Power':'USB 5 V','Modes':'Warm, natural, cool','Tripod':'Adjustable up to 140 cm'}),
 ('canvas-tote','travel','Everyday Canvas Tote','Bags & Accessories','#c29a67','#2c6c68',6500,24,'Heavy canvas shopping tote with stitched handles and interior pocket.',{'Material':'12 oz cotton canvas','Dimensions':'38 × 34 × 10 cm','Capacity':'12 L','Care':'Hand wash'}),
 ('backpack','travel','Urban Event Backpack','Bags & Accessories','#285c64','#e4b78d',21500,3,'Water-resistant commuter backpack with padded straps and laptop pocket.',{'Material':'Recycled polyester','Capacity':'20 L','Laptop sleeve':'15.6 in','Closures':'Dual zip'}),
 ('festival-shirt','wear','Festival Graphic T-shirt','Fashion & Clothing','#0d7880','#f5d39a',7900,32,'Relaxed-fit cotton event tee with original geometric demo print.',{'Material':'100% cotton','Weight':'180 gsm','Fit':'Relaxed/unisex','Care':'Machine wash cold'}),
 ('hoodie','wear','Cozy Event Hoodie','Fashion & Clothing','#754b77','#e8c7a5',14500,10,'Soft fleece pullover hoodie with front pouch and drawstring hood.',{'Material':'Cotton/polyester fleece','Weight':'300 gsm','Fit':'Regular','Care':'Wash inside out'}),
 ('flask','home','Insulated Travel Bottle','Home & Kitchen','#276b79','#dbbd91',9800,14,'Double-wall stainless-steel bottle with leak-resistant screw lid.',{'Capacity':'750 mL','Material':'304 stainless steel','Insulation':'Double wall','Care':'Hand wash'}),
 ('mug','home','Ceramic Celebration Mug','Home & Kitchen','#d9ac74','#1f716e',5500,0,'Glazed ceramic gift mug with a comfortable handle and original pattern.',{'Capacity':'350 mL','Material':'Glazed ceramic','Finish':'Satin','Care':'Hand wash'}),
 ('lantern','decor','Warm Table Lantern','Events & Decor','#bd9759','#36444b',12000,8,'Decorative battery-powered lantern for table centrepieces.',{'Material':'Metal / frosted acrylic','Height':'26 cm','Power':'AA batteries','Lighting':'Warm LED'}),
 ('gift-box','decor','Luxury Favour Gift Box','Events & Decor','#8c526b','#e8c8a5',4500,40,'Reusable favour box with ribbon closure for event keepsakes.',{'Material':'Rigid paperboard','Dimensions':'16 × 16 × 9 cm','Finish':'Matte','Includes':'Ribbon and tissue'}),
 ('notebook','stationery','Conference Hardcover Notebook','Gifts & Souvenirs','#315b83','#c39165',5500,16,'A5 hardcover journal with elastic closure and ruled pages.',{'Size':'A5','Pages':'160 ruled','Paper':'90 gsm','Binding':'Hardcover'}),
 ('lanyard','stationery','Premium Badge Lanyard','Gifts & Souvenirs','#0c7771','#e3be8d',2500,60,'Woven lanyard with metal clip and reusable badge holder.',{'Length':'90 cm','Width':'20 mm','Material':'Polyester','Includes':'Clear badge holder'}),
]
views=['Front','Three-quarter','Alternate colour','Close-up','Side detail','Lifestyle view','Packaging']
def rgb(h): return tuple(int(h[i:i+2],16) for i in (1,3,5))
def mix(a,b,f): return tuple(round(x*(1-f)+y*f) for x,y in zip(a,b))
def font(n,bold=False):
 try:return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans'+('-Bold' if bold else '')+'.ttf',n)
 except OSError:return ImageFont.load_default()
def art(product,n):
 k,store,name,cat,c1,c2,price,stock,desc,spec=product
 c,a=rgb(c1),rgb(c2)
 if n==2: c,a=a,c
 dark=mix(c,(20,26,38),.45); light=mix(c,(255,255,255),.25)
 bg=[(241,238,230),(226,235,236),(244,235,224),(229,231,238),(240,237,228),(230,234,225),(236,232,241)][n]
 im=Image.new('RGB',(S,S)); px=im.load()
 for y in range(S):
  for x in range(S):
   f=min(.20,((x-230)**2+(y-190)**2)/1250000); px[x,y]=mix(bg,(180,185,190),f)
 d=ImageDraw.Draw(im)
 # floor shadow and floating display card
 sh=Image.new('RGBA',(S,S)); sd=ImageDraw.Draw(sh);sd.ellipse((100,354,414,430),fill=(30,38,42,58)); sh=sh.filter(ImageFilter.GaussianBlur(17));im.paste(sh,(0,0),sh);d=ImageDraw.Draw(im)
 layer=Image.new('RGBA',(S,S));q=ImageDraw.Draw(layer)
 def rr(b,r,fill,outline=None,w=1):q.rounded_rectangle(b,r,fill=fill,outline=outline,width=w)
 def line(points,fill,width):q.line(points,fill=fill,width=width,joint='curve')
 def poly(points,fill,outline=None):q.polygon(points,fill=fill,outline=outline)
 # dimensional original product illustration, no brand logos
 if k=='headphones':
  q.arc((128,88,384,344),180,360,fill=dark,width=30);q.arc((145,106,367,330),180,360,fill=light,width=10)
  rr((112,207,187,355),32,dark);rr((121,220,187,343),26,c);rr((325,207,400,355),32,dark);rr((325,220,391,343),26,c)
  rr((138,235,176,329),16,light);rr((336,235,374,329),16,light);q.ellipse((352,311,359,318),fill=a)
 elif k=='ring-light':
  q.ellipse((148,68,364,284),fill=dark);q.ellipse((160,80,352,272),fill=c);q.ellipse((188,108,324,244),fill=(0,0,0,0));line([(256,265),(256,371)],dark,16)
  line([(256,365),(191,410)],dark,12);line([(256,365),(320,410)],dark,12);line([(256,365),(256,419)],dark,8);rr((228,150,284,231),8,dark);rr((234,158,278,223),5,a)
 elif k in ('canvas-tote','backpack'):
  if k=='canvas-tote':
   q.arc((172,112,340,252),180,360,fill=dark,width=22);poly([(137,203),(375,203),(354,374),(158,374)],dark);poly([(147,205),(365,205),(346,362),(166,362)],c);rr((204,248,308,315),6,a);line([(215,275),(297,275)],dark,3)
  else:
   q.arc((215,89,297,166),180,360,fill=dark,width=13);rr((143,139,369,382),46,dark);rr((152,146,360,369),44,c);rr((170,252,342,350),26,light);line([(172,269),(340,269)],dark,5);rr((247,157,265,219),6,a);line([(183,192),(329,192)],dark,5)
 elif k in ('festival-shirt','hoodie'):
  poly([(201,110),(153,130),(95,210),(141,258),(177,218),(177,375),(335,375),(335,218),(371,258),(417,210),(359,130),(311,110),(284,145),(229,145)],dark)
  poly([(203,121),(159,140),(109,209),(140,241),(185,200),(185,363),(327,363),(327,200),(372,241),(403,209),(353,140),(309,121),(283,153),(229,153)],c)
  if k=='hoodie':
   rr((210,79,302,165),30,dark);rr((221,92,291,155),28,light);line([(246,152),(235,219)],a,5);line([(266,152),(279,219)],a,5);rr((211,282,301,329),16,light)
  else:
   q.ellipse((212,195,300,283),fill=a);poly([(237,258),(256,210),(275,258)],dark);line([(230,270),(282,270)],dark,3)
 elif k in ('flask','mug'):
  if k=='flask':
   rr((200,94,312,164),16,dark);rr((185,143,327,383),34,dark);rr((192,149,320,371),31,c);rr((205,163,220,354),7,light);rr((219,243,293,294),7,a)
  else:
   q.ellipse((296,197,393,321),fill=dark);q.ellipse((311,215,374,302),fill=(0,0,0,0));rr((144,170,331,355),32,dark);rr((151,173,323,345),27,c);q.ellipse((151,150,323,206),fill=dark);q.ellipse((165,159,309,196),fill=a);line([(173,290),(305,290)],light,7)
 elif k=='lantern':
  q.arc((211,66,301,167),180,360,fill=dark,width=10);poly([(174,148),(204,105),(308,105),(338,148)],dark);rr((156,148,356,386),12,dark);rr((175,168,337,365),5,c);rr((186,177,326,352),6,(250,225,160));rr((248,182,264,349),7,dark);line([(184,294),(328,294)],dark,6);rr((149,363,363,391),8,dark)
 elif k=='gift-box':
  poly([(129,184),(271,129),(391,191),(251,250)],light);poly([(129,184),(251,250),(251,383),(129,312)],dark);poly([(251,250),(391,191),(391,313),(251,383)],c);poly([(181,163),(204,153),(326,213),(302,223)],a);poly([(240,245),(265,234),(265,377),(240,363)],a);q.ellipse((215,151,268,178),fill=a);q.ellipse((252,139,301,170),fill=a)
 elif k=='notebook':
  poly([(171,111),(363,146),(363,365),(169,390)],dark);poly([(159,99),(350,132),(350,351),(159,377)],c);poly([(350,139),(363,146),(363,365),(350,351)],(232,219,192));line([(176,108),(176,363)],light,7);line([(305,128),(305,357)],a,9);rr((201,189,286,263),5,a);line([(213,211),(273,211)],dark,4);line([(213,226),(273,226)],dark,3)
 elif k=='lanyard':
  q.arc((155,82,357,291),0,360,fill=dark,width=31);q.arc((164,91,348,282),0,360,fill=c,width=15);line([(212,260),(256,295),(300,260)],c,18);rr((247,285,266,316),5,a);rr((197,311,315,398),9,dark);rr((202,316,310,393),7,(244,244,235));rr((216,331,296,350),5,a);line([(218,366),(294,366)],dark,5)
 # Variations are different usable QA compositions, not factual photograph angles.
 angle=[0,-13,9,0,15,-8,0][n]
 if n==3:
  layer=layer.crop((130,160,382,412)).resize((420,420),Image.Resampling.LANCZOS)
  im.paste(layer,(46,34),layer)
 else:
  if n==4:layer=layer.resize((410,480),Image.Resampling.LANCZOS)
  if n==6:
   # QA specimen carton; product inset
   dd=ImageDraw.Draw(im);dd.rounded_rectangle((86,108,426,395),18,fill=(214,196,162),outline=(159,126,91),width=4)
   dd.rounded_rectangle((109,130,403,370),12,fill=(238,225,202));layer=layer.resize((348,348),Image.Resampling.LANCZOS)
  if angle:layer=layer.rotate(angle,resample=Image.Resampling.BICUBIC,expand=False)
  im.paste(layer,((S-layer.width)//2,(S-layer.height)//2-10),layer)
 d=ImageDraw.Draw(im)
 d.rounded_rectangle((17,17,125,44),12,fill=(255,255,255));d.text((27,22),'DEMO / QA',font=font(14,True),fill=(39,64,66))
 d.rounded_rectangle((16,443,496,496),14,fill=(255,255,255));d.text((29,451),name,font=font(17,True),fill=(27,39,47));d.text((29,474),f'{n+1:02}/07  •  {views[n]}  •  Synthetic illustration',font=font(12),fill=(70,83,88))
 return im
manifest={'stores':[dict(zip(('key','name','category','city'),s)) for s in STORES],'products':[]}
for prod in PRODUCTS:
 k,store,name,cat,c1,c2,price,stock,desc,spec=prod
 folder=P/k;folder.mkdir(exist_ok=True)
 images=[]
 for i in range(7):
  f=folder/f'{i+1:02}.jpg';art(prod,i).save(f,'JPEG',quality=80,optimize=True,progressive=False);images.append(f'images/qa-catalogue-v2/{k}/{i+1:02}.jpg')
 manifest['products'].append({'key':k,'store':store,'name':name,'category':cat,'description':desc,'specifications':spec,'priceMinor':price,'stock':stock,'images':images})
out=ROOT/'ops/qa';out.mkdir(parents=True,exist_ok=True);(out/'catalogue-v2.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n')
print(f'{len(STORES)} stores, {len(PRODUCTS)} products, {sum(len(x["images"]) for x in manifest["products"])} JPEGs')
