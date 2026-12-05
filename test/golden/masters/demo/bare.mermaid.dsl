
classDiagram


class Dojo{
            _name
_count
name
count
secret
            
        }
class EquipmentPart~T~{
            id
name
content
            mount()
unmount()
        }
Mountable~T~<|..EquipmentPart~T~
class SpellBook{
            pages
onCast
            
        }
class Weapon {
            <<interface>>
            
            tryHit()
        }
class Named {
            <<interface>>
            name
            
        }
class Magic {
            <<interface>>
            kind
            
        }
class BlackMagic {
            <<interface>>
            
            paintItBlack()
        }
class MagicWeapon~MT~ {
            <<interface>>
            magic
            tryMagicHit()
        }
class BlackMagicWeapon {
            <<interface>>
            
            
        }
class Attribute~T~ {
            <<interface>>
            id
value
description
            
        }
class Mountable~T~ {
            <<interface>>
            
            mount()
unmount()
        }
class Gender {
        <<enumeration>>
        Male
Female
Else
      }
class MagicDurability {
            <<type>>
            fire
water
            
        }
class Durable {
            <<type>>
            durability
magicDurability
            refresh()
        }
Magic<|..BlackMagic
Weapon<|..MagicWeapon~MT~
MagicWeapon~MT~<|..BlackMagicWeapon
class EnchantedDurability {
            <<type>>
            enchantment
            
        }
class Reinforced {
            <<type>>
            reinforcement
            
        }
Durable<|..EnchantedDurability
EnchantedDurability<|..Reinforced
class BaseWeapon{
            damage
durability
magicDurability
attributes
            refresh()
        }
class Katana{
            name
            tryHit()
doIt()
        }
class MagicKatana~MT~{
            magic
            tryMagicHit()
        }
class BlackMagicKatana{
            
            tryBlackMagicHit()
        }
class AttributeWithDefault~T~ {
            <<interface>>
            default
            
        }
EquipmentPart~T~<|--BaseWeapon
Durable<|..BaseWeapon
BaseWeapon<|--Katana
Weapon<|..Katana
Named<|..Katana
Katana<|--MagicKatana~MT~
MagicWeapon~MT~<|..MagicKatana~MT~
MagicKatana~MT~<|--BlackMagicKatana
MagicWeapon~BlackMagic~<|..BlackMagicKatana
Attribute~T~<|..AttributeWithDefault~T~
class Gladiator{
            canStrike
canDodge
            canParry()
        }
class Skill {
            <<interface>>
            
            strike()
dodge()
        }
class SkillFlags {
            <<type>>
            
            canParry()
        }
SkillFlags<|..Gladiator
class Ninja{
            gender
IdCnt
position
_weapon
secondaryWeapon
blockade
id
            fight()
        }
class Blockade {
            <<interface>>
            magic
physical
            
        }
class Viking~WT~{
            age
gender
weapon
secondaryWeapon
bag
            fight()
        }
class UberViking~WT~{
            belt
            
        }
class VikingWithKatana{
            
            
        }
class MagicViking{
            secondaryWeapon
superMagic[Name]
            
        }
Viking~WT~<|--UberViking~WT~
Viking~WT~<|--VikingWithKatana
Viking~WT~<|--MagicViking