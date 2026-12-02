"""Free starter cosmetics. These IDs grant no paid ownership or game advantage."""
from typing import Literal

FashionId = Literal['everyday', 'party', 'winter', 'summer', 'club', 'campus', 'sport',
                    'picnic', 'rain', 'pajama', 'marine', 'skate', 'vintage', 'festival', 'explorer']
OutfitId = Literal['basic', 'sky', 'coral', 'vest'] | FashionId
BottomId = Literal['navy-shorts'] | FashionId
ShoesId = Literal['white-sneakers'] | FashionId
HatId = Literal['none', 'rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake', 'horse',
                'sheep', 'monkey', 'rooster', 'dog', 'pig']
HairColor = Literal['natural', 'chocolate', 'black', 'ash', 'blonde', 'pink', 'blue', 'mint', 'lavender']
EyewearId = Literal['none', 'round-black', 'round-gold', 'star-pink', 'sun-black', 'heart-rose', 'sport-blue']
NeckwearId = Literal['none', 'knit-red', 'fluffy-blue', 'gingham-sage', 'sailor-navy', 'rain-yellow', 'moon-lavender']
GlovesId = Literal['none', 'cotton-white', 'fingerless-black', 'mitten-blue', 'mitten-pink', 'leather-brown', 'wristband-mint']
HeldId = Literal['none', 'balloon-red', 'balloon-star', 'balloon-heart', 'balloon-cloud', 'bubble-wand', 'picnic-basket']
