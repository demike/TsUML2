
classDiagram


class Company{
            +staff: Person[]
+founder: Person | Circle
            
        }
class Gallery{
            +unionProp: Named | Aged
+intersectionProp: NamedAndAged
+aliasUnionProp: NamedOrAged
+arrayOfUnion: (Named | Circle)[]
+colorProp: Color
+colorOrShape: Color | Shape
+shapeRef: Shape
+nodeRef: LinkedNode
+maybeCircle?: Circle
            +makeShape() Shape
+findCircle() Circle | undefined
        }
class Hidden{
            +secret: boolean
            
        }
class Wrapper{
            +hidden: Hidden
            
        }
class Employee {
            <<interface>>
            +employer: Company
            
        }
class NamedAndAged {
            <<type>>
            
            
        }
Circle<|--Hidden
Person<|..Employee
Named<|..NamedAndAged
Aged<|..NamedAndAged
Company  -- "0..*" Person
Company  --  Person
Company  --  Circle
Gallery  --  Named
Gallery  --  Aged
Gallery  --  Named
Gallery  --  Aged
Gallery  --  Named
Gallery  --  Aged
Gallery  -- "0..*" Named
Gallery  -- "0..*" Circle
Gallery  --  Color
Gallery  --  Shape
Gallery  --  Shape
Gallery  --  LinkedNode
Gallery  --  Circle
Wrapper  --  Hidden
Employee  --  Company
class Shape{
            +sides: number*
#count: number$
            +area() number*
+describe() string
        }
class Circle{
            +sides: 0
+radius: number
            +area() number
        }
class LinkedNode{
            +next?: LinkedNode
+children: LinkedNode[]
            
        }
class Named {
            <<interface>>
            +name: string
            
        }
class Aged {
            <<interface>>
            +age: number
            
        }
class Person {
            <<interface>>
            +nickname?: string
            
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
LinkedNode "0..*" --  LinkedNode