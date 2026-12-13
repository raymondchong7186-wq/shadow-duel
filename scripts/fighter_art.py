"""Pixel art for five articulated combatants. No runtime drawing dependencies."""
from math import hypot
from PIL import Image, ImageDraw, ImageFilter

if __package__:
    from .fighter_poses import neutral, strikes, STANCE
else:
    from fighter_poses import neutral, strikes, STANCE


def palette(colors):
    return ['#'+s for s in colors.split()]


INK = '#100f24'
WHITE = '#fffdf1'
SKIN = palette('602c47 a44942 de7452 ffaf70 ffdf9f')
BRONZE = palette('4d2240 843743 b55639 e98146 ffb064')
BONE = palette('283259 536595 96acd2 dae9fc fffdfa')
SCARLET = palette('4e173b 912143 d22b3c ff5140 ff9862')
NAVY = palette('14162f 252448 3a4068 616995 939cce')
AQUA = palette('112957 075591 068ac2 14daca 94fff5')
GOLD = palette('773236 b95821 f19427 ffcc46 fff1a1')
PURPLE = palette('22153f 422584 713acd ae67fa f1acff')
HAIR = palette('150f22 2b1834 563046 90464e d57351')

# Jacket, trousers, glove, boot, trim, limb width.
WARDROBE = {
    'ryu':   (BONE, BONE, SCARLET, NAVY, SCARLET, 1.0),
    'ken':   (SCARLET, NAVY, GOLD, SCARLET, GOLD, .98),
    'chun':  (AQUA, NAVY, BONE, BONE, GOLD, .84),
    'titan': (BRONZE, SCARLET, GOLD, SCARLET, GOLD, 1.24),
    'crow':  (PURPLE, NAVY, AQUA, PURPLE, AQUA, .95),
}


def outlined(im):
    # A one pixel contour even around fine moving details.
    contour = Image.new('RGBA', im.size, INK)
    contour.putalpha(im.getchannel('A').filter(ImageFilter.MaxFilter(3)))
    contour.alpha_composite(im)
    return contour


def offset(p,x,y):
    return (p[0]+x,p[1]+y)


def ink(d, pos, points, color):
    d.polygon([offset(pos,*pt) for pt in points], color)


def stroke(d, pos, pts, color, width=1):
    d.line([offset(pos,*pt) for pt in pts],color,width)


def segment(d,a,b,r0,r1,colors,far=False,crease=False):
    # Tapered volumes with a lit upper plane and a fold at the joint.
    x,y = a
    dx,dy = b[0]-x,b[1]-y
    length = max(1,hypot(dx,dy))
    nx,ny = dy/length,-dx/length
    if ny > 0 or (ny == 0 and nx < 0):
        nx,ny = -nx,-ny

    def pt(t,s):
        r = r0+(r1-r0)*t
        return (round(x+t*dx+nx*r*s),round(y+t*dy+ny*r*s))

    def facet(index, *points):
        d.polygon([pt(*p) for p in points],colors[max(0,index-int(far))])

    facet(1,(-.1,-.54),(.06,-1),(.71,-1),(1.09,-.63),(1.09,.55),
          (.79,.92),(.38,1.08),(.02,.84),(-.1,.4))
    facet(2,(-.08,-.25),(.31,-.78),(.69,-.51),(1,.03),(.86,.83),
          (.42,1.0),(.07,.75))
    facet(3,(.01,.25),(.38,.0),(.77,.28),(.84,.79),(.38,.96),(.12,.76))
    facet(4,(.13,.55),(.29,.91),(.63,.85),(.43,.6))
    if crease:
        facet(1,(.49,-.76),(.66,.33),(.97,.84),(.74,.17))
        facet(3,(.55,-.73),(.87,-.28),(.91,.28),(.76,-.11))


def boot(d,ankle,colors,trim,far,airborne):
    x,y = ankle
    c = colors
    if far:
        c = [colors[0]]+colors[:-1]
    # The planted sole stays at y=59. The airborne toe points with the kick.
    toe = -2 if airborne and y < 32 else 0
    ink(d,ankle,[(-3,-3),(2,-3),(3,-1),(6,toe),(7,1+toe),(7,2+toe),(-3,2)],c[0])
    ink(d,ankle,[(-2,-3),(1,-3),(2,-1),(6,toe),(6,1+toe),(-2,1)],c[2])
    stroke(d,ankle,[(0,-3),(2,-1),(5,toe)],c[4])
    stroke(d,ankle,[(-2,2),(6,2+toe)],BONE[2 if far else 3])
    stroke(d,ankle,[(-2,0),(1,-2)],trim[3])


def leg(d,p,far,style):
    key,_,pants,_,shoe,trim,scale = style
    knee,heel = (p.knee,p.heel) if far else (p.lead_knee,p.lead_heel)
    hip = offset(p.hip,-2 if far else 2,0)
    shin = shoe if key in ('chun','titan') else pants
    segment(d,knee,heel,3.75*scale,2.8*scale,shin,far,True)
    segment(d,hip,knee,5.0*scale,4.2*scale,pants,far,True)
    if key in ('ken','crow','titan'):
        stroke(d,knee,[(0,-2),(3,0),(1,1)],trim[2 if far else 3])
    boot(d,heel,shoe,trim,far,heel[1]<55)


def jacket(d,p,style,grounded):
    key,coat,pants,_,_,trim,size = style
    sh,h = p.shoulder,p.hip
    w,u = round(9*size),round(6*size)
    def top(x,y):
        return offset(sh,round(x*w),y)
    def waist(x,y):
        return offset(h,round(x*u),y)
    # Chest, latissimus, far side of waist.
    d.polygon([top(-1,-1),top(-.4,-4),top(.5,-4),top(.96,-2),top(1,5),
               waist(.95,-5),waist(1,3),waist(-1.15,3),waist(-1,-5),top(-1,5)],coat[1])
    d.polygon([top(-.65,-1),top(.2,-3),top(.87,-1),top(.99,4),waist(.72,-7),
               waist(.81,-2),waist(-.4,-4),top(-.73,6)],coat[2])
    d.polygon([top(-.5,0),top(.4,-3),top(.9,-1),top(.95,3),top(.61,6),top(-.5,4)],coat[3])
    d.polygon([top(-.52,-1),top(.25,-3),top(.68,-1),top(.13,1)],coat[4])
    d.polygon([waist(-.48,-8),waist(.78,-6),waist(-.22,-5),waist(-.7,-6)],coat[3])
    if key == 'titan':
        stroke(d,sh,[(-5,5),(0,6),(3,4),(8,5)],coat[1])
        stroke(d,sh,[(3,3),(3,8)],coat[2])
        for y in (-9,-7,-5):
            stroke(d,h,[(0,y),(3,y),(4,y-1)],coat[3])
        d.line([top(-.56,-3),waist(.7,-3)],NAVY[0],3)
        d.line([top(-.48,-3),waist(.85,-3)],SCARLET[2],1)
    elif key in ('ken','ryu'):
        d.polygon([top(-.25,-2),top(.65,-3),top(.36,6)],SKIN[1])
        d.polygon([top(-.13,-2),top(.53,-2),top(.32,3)],SKIN[3])
        d.line([top(-.45,-2),top(.29,6),waist(.05,-4)],coat[0],2)
        d.line([top(-.5,-2),top(.18,6),waist(-.1,-4)],coat[4],1)
        d.line([top(.6,-2),top(.32,6)],coat[1],2)
        stroke(d,sh,[(6,2),(7,3),(6,4)],trim[2])
    else:
        d.line([top(.12,-3),top(.54,4),waist(.25,-3)],trim[3])
        for i in (2,5):
            stroke(d,sh,[(2,i),(6,i-1)],trim[3])
        if key=='chun' and not grounded:
            ink(d,h,[(-5,-3),(-7,2),(-15,7),(-5,7),(1,1)],coat[2])
            stroke(d,h,[(-14,7),(-5,7),(-2,4)],GOLD[3])
    belt = NAVY if key=='ryu' else trim
    d.polygon([waist(-1,-4),waist(1,-4),waist(1,-1),waist(-1,0)],belt[0])
    d.line([waist(-1,-3),waist(1,-3)],belt[2],2)
    d.line([waist(-.2,-3),waist(.58,-3)],belt[4])
    if key=='titan':
        ink(d,h,[(-1,-4),(4,-4),(4,-1),(2,0),(-1,-1)],GOLD[3])
        stroke(d,h,[(0,-3),(1,-2),(3,-3)],SCARLET[2])
    if key in ('ryu','ken'):
        ink(d,h,[(1,-3),(3,-1),(0,5),(-4,8),(-4,5)],belt[1])
        stroke(d,h,[(1,-1),(0,3),(-3,6)],belt[3])


def fist(d,pos,glove,far,big):
    c = glove if not far else [glove[0]]+glove[:-1]
    r = 4 if big else 3
    ink(d,pos,[(-r,0),(-2,-r),(2,-r),(r,-2),(r,2),(1,r),(-2,r)],c[0])
    ink(d,pos,[(-r,-1),(-2,-r),(2,-r),(r,-1),(2,1),(-1,2),(-3,1)],c[2])
    ink(d,pos,[(-2,-r+1),(1,-r),(r,-1),(0,0),(-2,-1)],c[3])
    stroke(d,pos,[(-2,-r+1),(1,-r+1),(2,-r+2)],c[4])
    stroke(d,pos,[(-2,0),(0,1),(2,0)],c[1])
    stroke(d,pos,[(-2,1),(-1,2),(1,2)],c[3])


def arm(d,p,far,style):
    key,coat,_,glove,_,trim,size = style
    start = offset(p.shoulder,5 if far else -5,1)
    joint,end = (p.lead_elbow,p.lead_fist) if far else (p.elbow,p.fist)
    skin = BRONZE if key=='titan' else SKIN
    sleeve = coat if key in ('ken','chun','crow') else skin
    extended = far and end[0] > p.shoulder[0]+16
    segment(d,start,joint,3.8*size,3.1*size,sleeve,far and not extended)
    if key != 'titan':
        x,y = start
        d.ellipse((x-4,y-4,x+4,y+3),coat[1 if far else 2])
        ink(d,start,[(-4,-1),(-2,-4),(1,-4),(3,-2),(1,1),(-2,2)],coat[2 if far else 3])
        stroke(d,start,[(-3,-2),(-1,-4),(1,-4)],coat[3 if far else 4])
        stroke(d,start,[(-3,1),(-1,2),(2,1)],trim[2])
    else:
        x,y = start
        d.ellipse((x-5,y-4,x+4,y+3),skin[2])
        ink(d,start,[(-4,-1),(-2,-4),(2,-4),(4,0),(0,1)],skin[3])
        stroke(d,start,[(-3,-2),(-1,-3),(1,-3)],skin[4])
    forearm = coat if key=='crow' else skin
    segment(d,joint,end,3.2*size,2.5*size,forearm,far and not extended)
    wrist = tuple(round(.38*i+.62*j) for i,j in zip(joint,end))
    segment(d,wrist,end,3.1*size,3*size,NAVY if key=='chun' else glove,far)
    fist(d,end,glove,far and not extended,key in ('titan','crow'))


def head(d,h,key):
    skin = BRONZE if key=='titan' else SKIN
    hair = GOLD if key=='ken' else HAIR
    if key=='crow':
        ink(d,h,[(-8,4),(-6,-4),(-2,-7),(4,-6),(7,-2),(6,4),(2,7)],PURPLE[1])
        ink(d,h,[(-6,2),(-4,-4),(-2,-6),(4,-5),(7,-2),(1,-2)],PURPLE[2])
        stroke(d,h,[(-4,-4),(-2,-6),(3,-5),(6,-3)],PURPLE[4])
        ink(d,h,[(-2,1),(1,-2),(6,-2),(5,4),(2,6),(-2,5)],INK)
        stroke(d,h,[(1,0),(3,1),(5,0)],AQUA[4])
        stroke(d,h,[(-5,3),(0,6),(3,6)],PURPLE[3])
        return
    ink(d,h,[(-5,1),(-4,-4),(4,-4),(5,0),(6,2),(5,3),(4,6),(0,6),(-4,4)],skin[1])
    ink(d,h,[(-2,-3),(4,-3),(5,1),(6,2),(4,2),(4,5),(1,5),(-1,3)],skin[3])
    stroke(d,h,[(0,3),(2,2),(3,2)],skin[4])
    stroke(d,h,[(3,4),(4,4)],skin[0])
    stroke(d,h,[(1,1),(4,1)],WHITE)
    stroke(d,h,[(3,0),(3,1)],INK)
    stroke(d,h,[(0,-1),(2,0),(4,0)],INK)
    if key=='titan':
        ink(d,h,[(-4,1),(0,4),(2,3),(5,3),(4,6),(1,7),(-3,5)],HAIR[0])
        ink(d,h,[(-3,-4),(-3,-7),(1,-8),(4,-6),(5,-3)],HAIR[0])
        stroke(d,h,[(-2,-6),(1,-7),(3,-6)],SCARLET[3])
        stroke(d,h,[(2,4),(4,4)],WHITE)
        return
    if key=='chun':
        ink(d,h,[(-5,4),(-6,-3),(-4,-5),(0,-7),(4,-5),(6,-2),(2,-3),(0,-2),(-3,1)],HAIR[1])
        stroke(d,h,[(-4,-3),(-1,-5),(2,-5)],PURPLE[2])
        stroke(d,h,[(-4,-1),(-2,0),(-2,4)],HAIR[0])
        stroke(d,h,[(-4,2),(-4,4)],GOLD[4])
        return
    if key=='ken':
        ink(d,h,[(-6,5),(-8,2),(-6,2),(-9,-3),(-5,-2),(-7,-7),(-3,-6),
                 (1,-9),(5,-7),(7,-3),(3,-2),(2,0),(0,-3),(-2,2),(-4,1)],hair[1])
        ink(d,h,[(-7,-3),(-4,-3),(-5,-6),(-3,-5),(1,-8),(4,-6),(6,-3),
                 (2,-4),(2,-1),(0,-4),(-3,0),(-3,-2)],hair[3])
        stroke(d,h,[(-4,-5),(-2,-5),(1,-7),(3,-6)],hair[4])
        stroke(d,h,[(-6,1),(-5,3),(-4,2)],hair[3])
    else:
        ink(d,h,[(-5,2),(-7,-4),(-5,-4),(-6,-7),(-3,-6),(0,-8),(2,-6),
                 (6,-7),(4,-5),(6,-4),(4,-2),(-2,-1),(-3,2)],hair[0])
        stroke(d,h,[(-4,-5),(-2,-4),(0,-6),(2,-5),(4,-6)],hair[2])
        stroke(d,h,[(-5,-1),(0,-2),(4,-2)],SCARLET[2],2)
        stroke(d,h,[(-2,-2),(3,-3)],SCARLET[4])


def frame(key,p,i):
    im = Image.new('RGBA',(64,64))
    d = ImageDraw.Draw(im)
    style = (key,*WARDROBE[key])
    sh = p.shoulder
    h = offset(sh, max(-1,min(5,3+(sh[0]-p.hip[0])//3)), -8)
    wave = (0,1,2,1,0,-1,-2,-1)[i%8]
    # Tuck in loose fabric on knockdown, and keep a full outline at the edges.
    if i==28:
        h = offset(sh,-2,-9)
    if key=='ryu' and i!=28:
        ink(d,h,[(-4,-2),(-10,-1),(-15,wave-1),(max(1-h[0],-19),wave+1),(-11,wave+2),(-4,0)],SCARLET[2])
        stroke(d,h,[(-5,-2),(-11,0),(-14,wave-1)],SCARLET[3])
        stroke(d,h,[(-6,0),(-11,5),(-15,6-wave)],SCARLET[2],2)
    if key=='chun' and i!=28:
        ink(d,h,[(-3,-4),(-10,-7),(-15,-3),(-16,4+wave),(max(1-h[0],-21),8+wave),
                 (-15,7+wave),(-12,4),(-10,-2),(-5,-2)],NAVY[0])
        stroke(d,h,[(-7,-5),(-11,-5),(-14,-1),(-15,4+wave)],PURPLE[2])
        stroke(d,h,[(-5,-4),(-12,1),(-16,2+wave)],AQUA[3],2)
        stroke(d,h,[(-5,-5),(-7,-2)],GOLD[3],2)
    if key=='crow' and i!=28:
        ink(d,h,[(-4,5),(-14,7),(max(1-h[0],-19),4+wave),(-15,9+wave),(-4,9)],PURPLE[2])
        stroke(d,h,[(-4,5),(-13,7),(-16,6+wave)],PURPLE[4])
    leg(d,p,True,style)
    arm(d,p,True,style)
    leg(d,p,False,style)
    jacket(d,p,style,i==28)
    head(d,h,key)
    arm(d,p,False,style)
    return outlined(im)


def build_character_sheets(directory):
    for key in WARDROBE:
        poses = neutral(key)
        moves = strikes(key)
        # Keep legacy frame numbers working for the selection screen.
        for n, pair in enumerate((14,16,18,13,20,22,24)):
            if pair != 13:
                poses[pair:pair+2] = [moves[n][1],moves[n][3]]
        for sequence in moves:
            poses.extend(sequence)
        sheet = Image.new('RGBA',(512,64*11))
        for i,p in enumerate(poses):
            if p is None:
                # A laid-out pose keeps the same recognizable costume and head.
                body = STANCE._replace(shoulder=(30,22),heel=(24,57),knee=(24,46),lead_knee=(34,45),
                                       lead_heel=(30,57),lead_elbow=(39,30),
                                       lead_fist=(36,37),elbow=(23,30),fist=(26,36))
                sprite = frame(key,body,i).transpose(Image.Transpose.ROTATE_90)
                y = sprite.getbbox()[3]
                grounded = Image.new('RGBA',(64,64))
                grounded.paste(sprite, (0,61-y))
                sprite = grounded
            else:
                sprite = frame(key,p,i)
            sheet.paste(sprite,(i%8*64,i//8*64))
        sheet.save(directory / f'char_{key}_style.png')
