"""arcade-v1: deterministic integer simulation; mirrored by frontend/src/arcadeEngine.ts.

50 ticks/second. No client score, clock, randomness or collision result is trusted.
Input bits: left1 right2 rotate4 down8 drop16 climb32 turn64 launch128.
"""
import copy

VERSION = 'arcade-v1'
HONEY_VERSION = 'honey-v2'
HONEY_TUNED_VERSION = 'honey-v3'
HONEY_RECOVERY_VERSION = 'honey-v4'
BRICKS_VERSION = 'bricks-v2'
HONEY_PATTERNS = (
    '10001110', '10010110', '10011010', '10011100', '10100110', '10101010', '10101100',
    '10110010', '10110100', '11000110', '11001010', '11001100', '11010010', '11010100',
)
GAMES = ('honey', 'blocks', 'bricks')
MAX_TICKS = 60_000  # twenty minutes, bounded server replay in short chunks
SHAPES = [
    [[0,1],[1,1],[2,1],[3,1]], [[1,0],[2,0],[1,1],[2,1]],
    [[1,0],[0,1],[1,1],[2,1]], [[0,0],[0,1],[1,1],[2,1]],
    [[2,0],[0,1],[1,1],[2,1]], [[1,0],[2,0],[0,1],[1,1]],
    [[0,0],[1,0],[1,1],[2,1]],
]


def trunc(n, d):
    return (abs(n)//d) * (-1 if n < 0 else 1)


def random(s, n):
    s['rng'] = (s['rng'] * 1664525 + 1013904223) % 4294967296
    return s['rng'] % n


def event(s, name):
    s['event'], s['event_tick'] = name, s['tick']


def current_version(game):
    return HONEY_RECOVERY_VERSION if game == 'honey' else BRICKS_VERSION if game == 'bricks' else VERSION


def supports_version(game, version):
    return version == VERSION or (game == 'honey' and version in (HONEY_VERSION,HONEY_TUNED_VERSION,HONEY_RECOVERY_VERSION)) or (game == 'bricks' and version == BRICKS_VERSION)


def course(seed, step, version=HONEY_VERSION):
    if version == VERSION:
        if step < 5:
            return 1
        return 1 if ((seed + (step//5)*1103515245) % 4294967296) % 7 < 4 else -1
    if version not in (HONEY_VERSION,HONEY_TUNED_VERSION,HONEY_RECOVERY_VERSION):
        raise ValueError('Unsupported honey rules')
    if step < 3:
        return 1
    block, offset = divmod(step-3, 8)
    mixed = (seed ^ (((block+1)*0x9E3779B9) & 0xFFFFFFFF)) & 0xFFFFFFFF
    mixed = ((mixed ^ (mixed >> 16))*0x85EBCA6B) & 0xFFFFFFFF
    mixed = ((mixed ^ (mixed >> 13))*0xC2B2AE35) & 0xFFFFFFFF
    mixed = (mixed ^ (mixed >> 16)) & 0xFFFFFFFF
    direction = 1 if HONEY_PATTERNS[mixed % len(HONEY_PATTERNS)][offset] == '1' else -1
    orientation = -1 if block == 0 else (1 if mixed >> 31 else -1)
    return direction*orientation


def spawn(s):
    if not s['bag']:
        s['bag'] = list(range(7))
        for i in range(6, 0, -1):
            j = random(s, i+1)
            s['bag'][i], s['bag'][j] = s['bag'][j], s['bag'][i]
    shape = s['bag'].pop()
    s['piece'] = copy.deepcopy(SHAPES[shape])
    s['color'] = 1 + shape
    s['px'], s['py'], s['gravity'], s['lock'] = 3, 0, 0, 0
    if not fits(s, s['piece'], s['px'], s['py']):
        s['over'] = True


def fits(s, piece, x, y):
    return all(0 <= x+dx < 10 and 0 <= y+dy < 18 and not s['board'][(y+dy)*10+x+dx]
               for dx, dy in piece)


def lock_piece(s):
    for dx, dy in s['piece']:
        s['board'][(s['py']+dy)*10+s['px']+dx] = s['color']
    rows = [s['board'][y*10:y*10+10] for y in range(18)]
    remaining = [row for row in rows if 0 in row]
    removed = 18-len(remaining)
    s['board'] = [0]*(removed*10) + [v for row in remaining for v in row]
    s['lines'] += removed
    s['score'] += [0,100,280,500,800][removed]
    event(s, 'clear' if removed else 'land')
    spawn(s)


def stage(s):
    s['bricks'] = []
    for row in range(5 + min(2, s['stage']//5)):
        for col in range(10):
            if (col+row+s['stage']) % 7 == 0:
                continue
            hp = 2 if s['stage'] >= 4 and (col+row) % 4 == 0 else 1
            s['bricks'].append([col*90+55, row*52+130, hp, row*10+col])
    s['balls'], s['items'], s['launched'] = [], [], False
    s['width'], s['effect_until'] = 170, 0


def initial(game, seed, version=None):
    version = version or current_version(game)
    if not supports_version(game, version):
        raise ValueError('Unsupported game rules')
    s = dict(game=game, seed=seed, rng=seed, tick=0, score=0, over=False, won=False,
             mask=0, target=500, previous=0, event='', event_tick=-100, stage=1)
    if game == 'honey':
        s.update(steps=0, direction=1, fuel=30000, boost=0, boost_at=0, honey=0)
        if version != VERSION:
            s['rules_version'] = version
    elif game == 'blocks':
        s.update(board=[0]*180, bag=[], lines=0)
        spawn(s)
    else:
        s.update(paddle=500, width=170, lives=3, effect_until=0)
        stage(s)
        if version != VERSION:
            s['rules_version'] = version
    return s


def climb(s):
    if s['direction'] != course(s['seed'], s['steps'], s.get('rules_version', VERSION)):
        s['over'] = True
        event(s, 'fall')
        return
    s['steps'] += 1
    s['score'] += 10
    if s.get('rules_version') == HONEY_RECOVERY_VERSION and not s['boost']:
        s['fuel'] = min(30000, s['fuel']+600)
    event(s, 'step')
    if s['steps'] % 24 == 0:
        s['fuel'] = 30000
        s['honey'] += 1
        event(s, 'honey')
    if s['steps'] % 100 == 75 and s['boost'] == 0:
        s['boost'], s['boost_at'] = 15, s['tick']+4
        event(s, 'boost')


def honey_tick(s, pressed):
    if s['boost']:
        if s['tick'] >= s['boost_at']:
            s['direction'] = course(s['seed'], s['steps'], s.get('rules_version', VERSION))
            climb(s)
            s['boost'] -= 1
            s['boost_at'] = s['tick']+4
        return
    base_drain = 90 if s.get('rules_version') in (HONEY_TUNED_VERSION,HONEY_RECOVERY_VERSION) else 60 if s.get('rules_version') == HONEY_VERSION else 20
    s['fuel'] = max(0, s['fuel']-base_drain-min(5, s['steps']//200))
    if s['fuel'] == 0:
        s['over'] = True
        event(s, 'fall')
        return
    if pressed & 64:
        s['direction'] *= -1
    if pressed & 32 or (s.get('rules_version') in (HONEY_TUNED_VERSION,HONEY_RECOVERY_VERSION) and pressed & 64):
        climb(s)


def blocks_tick(s, mask, pressed):
    if mask & 3 and (pressed & 3 or s['tick'] % 5 == 0):
        x = s['px'] + (1 if mask & 2 else -1)
        if fits(s, s['piece'], x, s['py']):
            s['px'] = x
    if pressed & 4:
        rotated = [[3-y,x] for x,y in s['piece']]
        for dx in [0,-1,1,-2,2]:
            if fits(s, rotated, s['px']+dx, s['py']):
                s['piece'], s['px'] = rotated, s['px']+dx
                break
    if pressed & 16:
        while fits(s, s['piece'], s['px'], s['py']+1):
            s['py'] += 1
        lock_piece(s)
        return
    s['gravity'] += 1
    if s['gravity'] >= (3 if mask & 8 else max(10, 40-(s['lines']//4)*2)):
        s['gravity'] = 0
        if fits(s, s['piece'], s['px'], s['py']+1):
            s['py'] += 1
    if fits(s, s['piece'], s['px'], s['py']+1):
        s['lock'] = 0
    else:
        s['lock'] += 1
        if s['lock'] >= 18:
            lock_piece(s)


def power(s, kind):
    if kind == 'multi' and s['balls']:
        b = s['balls'][0]
        for vx in [-7,7]:
            if len(s['balls']) < 5:
                s['balls'].append([b[0],b[1],vx,-9])
    elif kind == 'wide':
        s['width'], s['effect_until'] = 238, s['tick']+600
    elif kind == 'small':
        s['width'], s['effect_until'] = 136, s['tick']+300
    event(s, kind)


def bricks_tick(s, mask, pressed):
    target = s['paddle'] + (18 if mask & 2 else -18 if mask & 1 else 0)
    if not mask & 3:
        target = s['target']
    s['paddle'] += max(-18, min(18, target-s['paddle']))
    s['paddle'] = max(s['width']//2, min(1000-s['width']//2, s['paddle']))
    if s['effect_until'] and s['tick'] >= s['effect_until']:
        s['width'], s['effect_until'] = 170, 0
    if not s['launched']:
        if pressed & 128:
            s['launched'], s['balls'] = True, [[s['paddle'],1215,4,-10]]
        return
    for b in s['balls']:
        # Double travel using the original collision step, not a larger jump.
        for _ in range(2 if s.get('rules_version') == BRICKS_VERSION else 1):
            old_x,old_y = b[0],b[1]
            b[0] += b[2]
            b[1] += b[3]
            if b[0] < 14 or b[0] > 986:
                b[0] = max(14,min(986,b[0]))
                b[2] *= -1
            if b[1] < 35:
                b[1], b[3] = 35, abs(b[3])
            if b[3] > 0 and old_y <= 1234 and b[1] >= 1234 and abs(b[0]-s['paddle']) <= s['width']//2+12:
                b[1] = 1234
                b[2] = max(-9,min(9,trunc(b[0]-s['paddle'],12))) or 2
                b[3] = -max(6,12-abs(b[2])//2)
                event(s,'bounce')
            for brick in s['bricks']:
                if brick[2] and abs(b[0]-brick[0]) < 52 and abs(b[1]-brick[1]) < 30:
                    brick[2] -= 1
                    if abs(old_y-brick[1]) >= 30:
                        b[3] *= -1
                        b[1] = brick[1]-31 if old_y < brick[1] else brick[1]+31
                    else:
                        b[2] *= -1
                        b[0] = brick[0]-53 if old_x < brick[0] else brick[0]+53
                    s['score'] += 10
                    event(s,'pop')
                    if not brick[2] and brick[3] % 20 in [7,17]:
                        kind = 'multi' if brick[3] % 20 == 7 else 'wide'
                        if s['stage'] >= 4 and brick[3] == 17:
                            kind = 'small'
                        s['items'].append([brick[0],brick[1],kind])
                    break
            if s.get('rules_version') == BRICKS_VERSION:
                if b[0] < 14:
                    b[0], b[2] = 14, abs(b[2])
                elif b[0] > 986:
                    b[0], b[2] = 986, -abs(b[2])
    s['balls'] = [b for b in s['balls'] if b[1] < 1370]
    for item in s['items']:
        item[1] += 7
        if 1220 <= item[1] <= 1270 and abs(item[0]-s['paddle']) <= s['width']//2+15:
            power(s,item[2])
            item[1] = 1500
    s['items'] = [item for item in s['items'] if item[1] < 1400]
    if all(brick[2] == 0 for brick in s['bricks']):
        s['score'] += 300
        s['stage'] += 1
        event(s,'clear')
        if s['stage'] > 12:
            s['over'],s['won'] = True,True
        else:
            stage(s)
    elif not s['balls']:
        s['lives'] -= 1
        s['launched'] = False
        s['items'] = []
        s['width'],s['effect_until'] = 170,0
        event(s,'life')
        if not s['lives']:
            s['over'] = True


def step(s, mask, target=500):
    if s['over']:
        return
    pressed = mask & ~s['previous']
    s['mask'],s['target'],s['previous'] = mask,target,mask
    s['tick'] += 1
    if s['game'] == 'honey':
        honey_tick(s,pressed)
    elif s['game'] == 'blocks':
        blocks_tick(s,mask,pressed)
    else:
        bricks_tick(s,mask,pressed)
    if s['tick'] >= MAX_TICKS:
        s['over'] = True
        event(s,'complete')


def replay(state, ticks, inputs, version=None):
    s = copy.deepcopy(state)
    if version is not None:
        if not supports_version(s['game'], version):
            raise ValueError('Unsupported game rules')
        if version != VERSION:
            s['rules_version'] = version
        else:
            s.pop('rules_version', None)
    index = 0
    mask,target = s['mask'],s['target']
    for t in range(ticks):
        if index < len(inputs) and inputs[index][0] == t:
            _,mask,target = inputs[index]
            index += 1
        step(s,mask,target)
    return s
