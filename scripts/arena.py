"""Moonlit harbour. Bake at 3:1 for a pixel grid matching the fighters."""
from pathlib import Path
from random import Random
from math import sin, pi
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

SRC = Path(__file__).with_name('skyline')
SIZE = (480, 240)


def bake(out, compact=False):
    rng = Random(112)
    sky = Image.new('RGB', SIZE)
    d = ImageDraw.Draw(sky)
    for y in range(240):
        f = min(1, y / 150)
        d.line((0,y,480,y), (int(9+105*f*f), int(12+42*f), int(38+95*f)))
    for _ in range(180):
        d.point((rng.randrange(480),rng.randrange(130)),rng.choice(['#6876ad','#fcada7','#5c4798']))
    # Low, warm moon against cool marine haze
    glow = Image.new('RGB', SIZE)
    ImageDraw.Draw(glow).ellipse((149,41,222,114), '#ff7056')
    sky = ImageChops.add(sky,glow.filter(ImageFilter.GaussianBlur(20)))
    d = ImageDraw.Draw(sky)
    # The phone layout reserves a lower strip for both thumbs.
    left, right = (166,205) if compact else (158,213)
    d.ellipse((left,50,right,105),'#ffdcad')
    for y in range(74,106,4):
        d.line((left,y,right,y), '#ed8e8b')
    def layer(key, size):
        return Image.open(SRC / (key+'.png')).convert('RGBA').resize(size, Image.Resampling.NEAREST)
    clouds = layer('Cloud_01', SIZE)
    sky.paste(clouds,(0,10),clouds.getchannel('A').point(lambda a: a*0.46))
    far = layer('Back_01', (480,170))
    sky.paste(far,(0,19),far.getchannel('A').point(lambda a:a*0.58))
    buildings = layer('Front_02',(480,162))
    sky.paste(buildings,(0,24),buildings)
    sky = Image.blend(sky, Image.new('RGB',SIZE,'#1f2057'),.20)
    # Reflected windows across the harbour
    for y in range(158,186):
        row = sky.crop((0,156-(y-158)*2,480,157-(y-158)*2))
        sky.paste(ImageChops.offset(row,rng.randint(-6,6),0),(0,y))
    d = ImageDraw.Draw(sky,'RGBA')
    for y in range(126,186):
        d.line((0,y,480,y), (10,16,48,min(180,(y-126)*4)))
    for _ in range(450):
        x,y=rng.randrange(480),rng.randrange(158,185)
        d.line((x,y,x+rng.randint(1,7),y),rng.choice([(62,155,255,65),(245,115,155,70)]))
    if compact:
        sky.resize((1440,500),0).save(out/'sky_touch.png')
        return
    sky.resize((1440,720),0).save(out/'bg_arena.png')
    bake(out, compact=True)

    deck = Image.new('RGBA', SIZE)
    d = ImageDraw.Draw(deck)
    light = Image.new('RGBA', SIZE)
    l = ImageDraw.Draw(light)
    # Hanging lines, lanterns, billboard scaffolding
    for side in (0,1):
        def px(x):
            return 479-x if side else x
        def rect(x1,y1,x2,y2,c):
            d.rectangle((min(px(x1),px(x2)),y1,max(px(x1),px(x2)),y2),c)
        ink='#0c0d24'
        for x in (30,76):
            rect(x,0,x+5,182,ink)
            rect(x+5,0,x+5,180,'#393452')
        for y in range(12,170,26):
            rect(16,y,86,y+2,ink)
            d.line((px(34),y,px(77),y+26),ink,3)
        for height in (14,20,35):
            d.line([(px(x), int(height+sin(x*pi/168)*36-x*.115)) for x in range(185)], ink, 1)
        for x in (95,117,140,163):
            y=int(35+sin(x*pi/168)*36-x*.115)
            xx=px(x)
            d.line((xx,y,xx,y+19),ink)
            d.rectangle((xx-2,y+3,xx+2,y+16),ink)
            d.ellipse((xx-4,y+5,xx+4,y+14),'#ea424d')
            d.ellipse((xx-2,y+6,xx+2,y+13),'#ffac59')
            l.ellipse((xx-5,y+4,xx+5,y+15),'#ff502c')
        border = '#49edea' if side else '#ff506c'
        rect(49,48,85,138,ink)
        rect(51,50,83,136,border)
        rect(52,51,82,135,'#191639')
        rect(55,53,79,54,border)
        rect(55,131,79,132,border)
        for j,word in enumerate(('街機' if side else '九龍')):
            x,y=px(67),78+j*30
            try:
                font=ImageFont.truetype('msyhbd.ttc',26)
            except OSError:
                font=ImageFont.load_default(size=20)
                word=('VS' if side else 'HK')[j]
            box=font.getbbox(word)
            pos=(x-(box[2]+box[0])//2,y-(box[3]+box[1])//2)
            l.text(pos,word,font=font,fill=border,stroke_width=1)
            d.text(pos,word,font=font,fill='#fff4cd',stroke_width=0)
    # Horizontal railing, studs and safety lights
    for x in range(0,480,12):
        d.line((x-15,165,x,180),'#24203a')
        d.line((x,165,x-15,180),'#24203a')
    for y in (162,179):
        d.rectangle((0,y,480,y+3),'#100f27')
        d.line((0,y,480,y),'#855075')
    for x in range(0,480,48):
        d.rectangle((x,159,x+5,182),'#100e21')
        d.rectangle((x,159,x+5,160),'#ff8c7c')
        l.rectangle((x-1,158,x+6,161),'#ff4248')
    for y in range(183,240):
        t=(y-183)/57
        d.line((0,y,480,y),(int(39-22*t),int(35-21*t),int(65-28*t)))
    for x in range(-40,520,42):
        d.line((x,183,240+(x-240)*1.75,240),'#100e21')
    for y in [184,188,195,206,224]:
        d.line((0,y,480,y),'#100e21')
        d.line((0,y+1,480,y+1),'#3c3356')
    for x in range(0,480,48):
        d.rectangle((x+8,181,x+38,182),'#f97168')
        l.rectangle((x+8,181,x+38,182),'#e73f53')
    for x0,c in [(66,'#e33b63'),(182,'#fc9074'),(278,'#b552d5'),(412,'#37cded')]:
        for _ in range(200):
            x=int(rng.gauss(x0,19))
            y=int(184+54*rng.random()**1.6)
            length=rng.randint(1,11)
            l.line((x,y,x+length,y),c)
            if rng.random()<.42:
                d.line((x,y,x+length,y),tuple(int(c[i:i+2],16)//2 for i in (1,3,5)))
    for radius in (6,2):
        blurred=light.convert('RGB').filter(ImageFilter.GaussianBlur(radius)).point(lambda v:v*.56)
        deck=Image.merge('RGBA',(*ImageChops.add(deck.convert('RGB'),blurred,scale=1).split(),deck.getchannel('A')))
    extended=Image.new('RGBA',(480,296),'#070a14')
    extended.paste(deck,(0,0))
    # The touch layout reveals the extra 168px beneath the playfield.
    for y in range(212,240):
        row=deck.crop((0,y,480,y+1))
        extended.paste(Image.blend(row,Image.new('RGBA',(480,1),'#070a14'),(y-212)/27),(0,y))
    extended.resize((1440,888),0).save(out/'harbour.png')
