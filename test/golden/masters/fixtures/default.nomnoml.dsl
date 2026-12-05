#.interface: fill=lightblue
#.enumeration: fill=lightgreen
#.type: fill=lightgray

[Company|+staff: Person\[\];+founder: Person \| Circle|]
[Gallery|+unionProp: Named \| Aged;+intersectionProp: NamedAndAged;+aliasUnionProp: NamedOrAged;+arrayOfUnion: (Named \| Circle)\[\];+colorProp: Color;+colorOrShape: Color \| Shape;+shapeRef: Shape;+nodeRef: LinkedNode;+maybeCircle?: Circle|+makeShape(): Shape;+findCircle(): Circle \| undefined]
[Hidden|+secret: boolean|]
[Wrapper|+hidden: Hidden|]
[<interface>Employee|+employer: Company|]
[<type>NamedAndAged||]
[Circle]<:-[Hidden]
[Person]<:--[Employee]
[Named]<:--[NamedAndAged]
[Aged]<:--[NamedAndAged]
[Shape|+abstract sides: number;\#static count: number|+abstract area(): number;+describe(): string]
[Circle|+sides: 0;+radius: number|+area(): number]
[LinkedNode|+next?: LinkedNode;+children: LinkedNode\[\]|]
[<interface>Named|+name: string|]
[<interface>Aged|+age: number|]
[<interface>Person|+nickname?: string|]
[<enumeration>Color|Red;Green;Blue]
[Shape]<:-[Circle]
[Named]<:--[Person]
[Aged]<:--[Person]