#.interface: fill=lightblue
#.enumeration: fill=lightgreen
#.type: fill=lightgray

[Company|staff;founder|]
[Gallery|unionProp;intersectionProp;aliasUnionProp;arrayOfUnion;colorProp;colorOrShape;shapeRef;nodeRef;maybeCircle|makeShape();findCircle()]
[Hidden|secret|]
[Wrapper|hidden|]
[<interface>Employee|employer|]
[<type>NamedAndAged||]
[Circle]<:-[Hidden]
[Person]<:--[Employee]
[Named]<:--[NamedAndAged]
[Aged]<:--[NamedAndAged]
[Shape|sides;count|area();describe()]
[Circle|sides;radius|area()]
[LinkedNode|next;children|]
[<interface>Named|name|]
[<interface>Aged|age|]
[<interface>Person|nickname|]
[<enumeration>Color|Red;Green;Blue]
[Shape]<:-[Circle]
[Named]<:--[Person]
[Aged]<:--[Person]