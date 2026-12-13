"""Key poses in 64 px sprite space, facing right; ground reference is row 59."""

from typing import NamedTuple


class Pose(NamedTuple):
    # First leg is the planted leg on kicks, first arm is the guard on jabs.
    hip: tuple
    shoulder: tuple
    knee: tuple
    heel: tuple
    lead_knee: tuple
    lead_heel: tuple
    elbow: tuple
    fist: tuple
    lead_elbow: tuple
    lead_fist: tuple


def tween(a, b, t):
    return Pose(*(tuple(round(i+(j-i)*t) for i, j in zip(p,q)) for p,q in zip(a,b)))


STANCE = Pose((29,37),(31,22),(21,46),(13,57),(42,44),(41,57),
              (22,30),(31,24),(44,28),(47,18))
LOW = Pose((26,49),(30,34),(15,53),(13,57),(40,46),(43,57),
           (22,43),(32,38),(42,40),(46,30))
JUMP = Pose((29,36),(30,21),(23,46),(12,45),(43,33),(39,45),
            (21,29),(30,23),(42,25),(45,15))
LOAD = Pose((25,40),(24,25),(17,47),(13,57),(38,46),(41,57),
            (14,32),(24,30),(37,31),(43,22))
PUNCH = Pose((33,38),(38,23),(23,47),(13,57),(44,45),(41,57),
             (25,30),(36,26),(48,22),(58,22))
CHAMBER = Pose((26,35),(24,20),(20,46),(15,57),(39,30),(35,42),
               (14,26),(21,20),(36,24),(40,16))
KICK = Pose((27,35),(19,22),(21,45),(15,57),(40,28),(54,21),
            (9,31),(7,22),(30,29),(35,21))
SLIDE = Pose((25,51),(19,37),(13,54),(12,57),(40,54),(55,56),
             (10,46),(7,56),(31,42),(36,34))
DIVE = Pose((27,36),(21,22),(17,44),(7,39),(41,43),(54,50),
            (11,30),(8,20),(32,27),(39,21))
CUP = Pose((25,40),(25,25),(17,47),(13,57),(39,45),(41,57),
           (12,34),(21,38),(34,35),(26,40))
CAST = Pose((32,40),(39,26),(23,48),(13,57),(45,47),(42,57),
            (42,34),(54,32),(47,25),(56,24))
UPPER = Pose((31,36),(33,20),(25,47),(17,54),(43,32),(41,44),
             (21,28),(31,26),(45,18),(47,6))
KNEE = Pose((30,36),(28,21),(26,47),(16,52),(45,26),(42,40),
            (17,26),(24,19),(40,26),(43,16))
HAMMER = Pose((27,35),(29,20),(17,43),(9,38),(40,41),(37,51),
              (19,14),(26,6),(40,14),(35,6))
SLAM = Pose((27,48),(36,37),(15,52),(13,57),(39,46),(41,57),
            (36,48),(47,55),(50,43),(52,54))


def idle(key, i):
    stance = STANCE
    if key == 'crow':
        stance = stance._replace(shoulder=(32,23), elbow=(25,29), fist=(34,21),
                                lead_elbow=(43,29), lead_fist=(46,19))
    if key == 'chun':
        stance = stance._replace(shoulder=(29,21), elbow=(17,26), fist=(25,31),
                                lead_elbow=(41,27), lead_fist=(51,20))
    if key == 'titan':
        stance = stance._replace(shoulder=(32,23), elbow=(20,32), fist=(30,28),
                                lead_elbow=(45,30), lead_fist=(50,22))
    if key == 'ken':
        stance = stance._replace(hip=(28,36), knee=(20,46), lead_heel=(44,57),
                                elbow=(19,31), fist=(29,29), lead_fist=(49,20))
    dy = (0,1,2,1)[i]
    dx = (0,0,-1,-1)[i]
    return Pose(*((x+dx,y+dy) if n in (0,1,6,8) else
                  (x-dx,y+dy//2) if n in (7,9) else (x,y)
                  for n,(x,y) in enumerate(stance)))


def neutral(key):
    base = idle(key,0)
    walk = [
        base._replace(knee=(19,47),heel=(11,57),lead_knee=(44,45),lead_heel=(45,57)),
        base._replace(knee=(25,46),heel=(18,53)),
        idle(key,1)._replace(knee=(28,47),heel=(20,57),lead_knee=(40,45),lead_heel=(38,57)),
        idle(key,2)._replace(lead_knee=(45,42),lead_heel=(42,54)),
    ]
    guard = dict(elbow=(33,31),fist=(37,20),lead_elbow=(43,28),lead_fist=(42,17))
    block = base._replace(shoulder=(26,23), **guard)
    block_low = LOW._replace(shoulder=(25,35), **{k:(x-1,y+12) for k,(x,y) in guard.items()})
    hit = base._replace(hip=(28,39),shoulder=(20,26),elbow=(9,30),fist=(8,19),
                        lead_elbow=(31,31),lead_fist=(37,22))
    win = base._replace(lead_elbow=(43,16),lead_fist=(43,6))
    return [idle(key,i) for i in range(4)] + walk + [
        LOW, LOW._replace(shoulder=(30,35),lead_fist=(47,32)), block, block_low, JUMP,
        DIVE, LOAD, PUNCH, CHAMBER, KICK, LOW, SLIDE, CUP, CAST, LOAD, UPPER, CUP, CAST,
        hit, tween(hit, base, .4), None, tween(LOW,base,.4), win,win._replace(lead_fist=(45,8))
    ]


def sequence(rest, load, swing, contact, follow, retract, finish=None):
    # Three acceleration frames, two contact frames and three deceleration frames.
    return [tween(rest,load,.55), load, swing, contact, follow,
            retract, tween(retract,finish or rest,.45), tween(retract,finish or rest,.8)]


def strikes(key):
    rest = idle(key,0)
    jab = sequence(rest, tween(rest,LOAD,.45),
                   PUNCH._replace(shoulder=(34,23),lead_elbow=(43,27),lead_fist=(52,21)),
                   PUNCH,PUNCH._replace(lead_fist=(57,23),lead_elbow=(49,23)),
                   PUNCH._replace(lead_elbow=(43,30),lead_fist=(49,21)))
    kick = sequence(rest, CHAMBER, KICK._replace(lead_knee=(39,25),lead_heel=(49,34)), KICK,
                    KICK._replace(lead_heel=(53,17),lead_knee=(39,26)),
                    CHAMBER._replace(lead_knee=(41,31),lead_heel=(45,43)))
    sweep = sequence(LOW, LOW._replace(hip=(22,49),shoulder=(22,34),lead_heel=(35,57)),
                     SLIDE._replace(lead_knee=(39,49),lead_heel=(46,56)), SLIDE,
                     SLIDE._replace(lead_knee=(40,55),lead_heel=(54,57)),
                     SLIDE._replace(lead_knee=(40,50),lead_heel=(48,57)),rest)
    air = sequence(JUMP,JUMP._replace(lead_knee=(42,30),lead_heel=(34,40)),
                   DIVE._replace(lead_knee=(41,36),lead_heel=(48,47)),DIVE,
                   DIVE._replace(lead_heel=(53,52)),tween(DIVE,JUMP,.4))
    cast = sequence(rest, CUP, tween(CUP,CAST,.57),CAST,
                    CAST._replace(shoulder=(37,27),lead_fist=(55,25)),
                    CAST._replace(lead_elbow=(43,31),lead_fist=(51,28),
                                  elbow=(33,37),fist=(43,34)))
    rising = sequence(rest, tween(rest,LOW,.48),tween(LOW,UPPER,.5),
                      UPPER,UPPER._replace(lead_fist=(44,5)), JUMP)
    rush = sequence(rest, LOAD,tween(LOAD,PUNCH,.63), PUNCH,
                    PUNCH._replace(shoulder=(40,26),lead_fist=(58,26),lead_elbow=(49,26)),
                    tween(PUNCH,rest,.4))
    flurry = kick.copy()
    flurry[3] = KICK._replace(lead_knee=(41,34),lead_heel=(55,36))
    flurry[4] = KICK._replace(lead_knee=(41,27),lead_heel=(52,17))
    if key == 'ryu':
        special = [cast,rising,sequence(rest, CUP._replace(elbow=(9,28),fist=(16,35)),
                    tween(CUP,CAST,.5),CAST,CAST._replace(fist=(55,33),lead_fist=(58,23)),
                    tween(CAST,rest,.35))]
    elif key == 'ken':
        special = [flurry,sequence(rest,LOAD,CHAMBER,KNEE,KNEE._replace(lead_knee=(44,23)),JUMP),
                   [p._replace(knee=(19,44),heel=(10,43)) if 2<=i<=5 else p for i,p in enumerate(flurry)]]
    elif key == 'chun':
        special = [flurry,sequence(rest,CHAMBER,JUMP,DIVE,
                     DIVE._replace(lead_knee=(41,44),lead_heel=(51,55)), JUMP),
                   [p._replace(elbow=(10,30),fist=(12,40)) if 2<=i<=5 else p for i,p in enumerate(flurry)]]
    elif key == 'titan':
        special = [rush,sequence(rest,LOAD,tween(rest,CAST,.5),CAST,
                     CAST._replace(elbow=(29,29),fist=(37,23),lead_elbow=(47,28),lead_fist=(44,18)),LOW),
                   sequence(rest,LOW,tween(LOW,HAMMER,.65),HAMMER,
                            HAMMER._replace(lead_fist=(39,6),fist=(28,5)),SLAM)]
    else:
        special = [rush,sequence(rest,LOW,tween(LOW,PUNCH,.4),
                     PUNCH._replace(lead_elbow=(49,30),lead_fist=(54,19)),
                     PUNCH._replace(lead_elbow=(47,24),lead_fist=(51,13)),tween(PUNCH,rest,.5)),
                   sequence(rest,LOAD,tween(rest,PUNCH,.6), PUNCH,
                            PUNCH._replace(lead_elbow=(46,24),lead_fist=(51,14)),tween(PUNCH,rest,.43))]
    return [jab,kick,sweep,air,*special]
