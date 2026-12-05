
classDiagram


class Company{
            staff
founder
            
        }
class Gallery{
            unionProp
intersectionProp
aliasUnionProp
arrayOfUnion
colorProp
colorOrShape
shapeRef
nodeRef
maybeCircle
            makeShape()
findCircle()
        }
class Hidden{
            secret
            
        }
class Wrapper{
            hidden
            
        }
class Employee {
            <<interface>>
            employer
            
        }
class NamedAndAged {
            <<type>>
            
            
        }
Circle<|--Hidden
Person<|..Employee
Named<|..NamedAndAged
Aged<|..NamedAndAged
class Shape{
            sides
count
            area()
describe()
        }
class Circle{
            sides
radius
            area()
        }
class LinkedNode{
            next
children
            
        }
class Named {
            <<interface>>
            name
            
        }
class Aged {
            <<interface>>
            age
            
        }
class Person {
            <<interface>>
            nickname
            
        }
class Color {
        <<enumeration>>
        Red
Green
Blue
      }
Shape<|--Circle
Named<|..Person
Aged<|..Person