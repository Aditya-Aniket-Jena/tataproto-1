"""Envelope and collision tests in metres. Non-upright cells use conservative AABBs."""
from itertools import combinations, product
from math import cos, hypot, radians, sin, sqrt

EPS = 1e-8

def footprint(enc):
    if enc["shape"] == "curved":
        curve=enc["curve"]
        angle=radians(curve["bendDeg"])
        radius=curve["lengthM"]/angle
        def edge(r):
            return [(r*sin(angle*(i/24-.5)),r*cos(angle*(i/24-.5))) for i in range(25)]
        points=edge(radius+curve["widthM"]/2)+list(reversed(edge(radius-curve["widthM"]/2)))
        cx=(min(x for x,z in points)+max(x for x,z in points))/2
        cz=(min(z for x,z in points)+max(z for x,z in points))/2
        return [(x-cx,z-cz) for x,z in points]
    if enc["shape"] == "polygon":
        return [tuple(p) for p in enc["polygon"]]
    w, _, d = enc["sizeM"]
    x,z=w/2,d/2
    if enc["shape"] == "l":
        return [(-x,-z),(x,-z),(x,0),(0,0),(0,z),(-x,z)]
    return [(-x,-z),(x,-z),(x,z),(-x,z)]

def edges(poly):
    return list(zip(poly,poly[1:]+poly[:1]))

def area_perimeter(poly):
    sides=edges(poly)
    area=abs(sum(a[0]*b[1]-a[1]*b[0] for a,b in sides))/2
    return area,sum(hypot(b[0]-a[0],b[1]-a[1]) for a,b in sides)

def _orient(a,b,c):
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])

def _on_segment(a,b,p):
    return all(min(a[i],b[i])-EPS <= p[i] <= max(a[i],b[i])+EPS for i in (0,1))

def intersects(a,b,c,d):
    p,q,r,s=_orient(a,b,c),_orient(a,b,d),_orient(c,d,a),_orient(c,d,b)
    return ((p*q<0 and r*s<0) or (abs(p)<1e-12 and _on_segment(a,b,c))
            or (abs(q)<1e-12 and _on_segment(a,b,d)) or (abs(r)<1e-12 and _on_segment(c,d,a))
            or (abs(s)<1e-12 and _on_segment(c,d,b)))

def polygon_error(poly):
    if len(poly)<3:
        return "Footprint needs at least three vertices."
    sides=edges(poly)
    if any(hypot(a[0]-b[0],a[1]-b[1])<EPS for a,b in sides):
        return "Footprint contains a zero-length edge."
    for (i,(a,b)),(j,(c,d)) in combinations(enumerate(sides),2):
        if j!=i+1 and not (i==0 and j==len(poly)-1) and intersects(a,b,c,d):
            return "Footprint edges cross or touch. Use a simple polygon."
    if area_perimeter(poly)[0]<1e-9:
        return "Footprint has negligible area."
    return None

def _inside(point,poly):
    x,z=point
    inside=False
    for (x1,z1),(x2,z2) in edges(poly):
        if (z1>z)!=(z2>z) and x<(x2-x1)*(z-z1)/(z2-z1)+x1:
            inside=not inside
    return inside

def _distance(point,a,b):
    dx,dz=b[0]-a[0],b[1]-a[1]
    den=dx*dx+dz*dz
    fraction=max(0,min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dz)/den)) if den else 0
    return hypot(point[0]-a[0]-fraction*dx,point[1]-a[1]-fraction*dz)

def projected_bounds(cdef,instance):
    """Half extents for Three.js XYZ Euler convention, plus upright cylinder flag."""
    rx,ry,rz=map(radians,instance["rotationDeg"])
    a,b,c,d,e,f=cos(rx),sin(rx),cos(ry),sin(ry),cos(rz),sin(rz)
    rows=((c*e,-c*f,d),(a*f+b*e*d,a*e-b*f*d,-b*c),
          (b*f-a*e*d,b*e+a*f*d,a*c))
    w,h,depth=cdef["sizeM"]
    if cdef["shape"]=="cylindrical":
        return [h*abs(row[1])/2+w*sqrt(max(0,1-row[1]**2))/2 for row in rows], abs(rows[1][1])>1-1e-12
    return [sum(abs(x)*length/2 for x,length in zip(row,(w,h,depth))) for row in rows], False

def _fits(pos,half,upright,poly,enc):
    x,y,z=pos
    dx,dy,dz=half
    w,h,dep=enc["sizeM"]
    wall=enc["wallM"]-EPS
    if y-dy < wall or y+dy > h-wall:
        return False
    if enc["shape"]=="rectangle":
        return abs(x)+dx<=w/2-wall and abs(z)+dz<=dep/2-wall
    sides=edges(poly)
    if upright:
        return _inside((x,z),poly) and all(_distance((x,z),a,b)>=dx+wall for a,b in sides)
    box=[(x-dx,z-dz),(x+dx,z-dz),(x+dx,z+dz),(x-dx,z+dz)]
    if not all(_inside(p,poly) for p in box):
        return False
    # A concave notch may cut through a box while all four corners remain inside.
    for a,b in sides:
        for c,d in edges(box):
            if intersects(a,b,c,d) or min(_distance(a,c,d),_distance(b,c,d),_distance(c,a,b),_distance(d,a,b)) < wall:
                return False
    return True

def geometry_conflicts(design):
    enc=design["enclosure"]
    poly=footprint(enc)
    error=polygon_error(poly)
    if error:
        return [(error,"enclosure")]
    w,h,d=enc["sizeM"]
    if min(w,h,d) <= 2*enc["wallM"]:
        return [("Wall thickness consumes the enclosure interior.","enclosure")]
    if enc["shape"] in ("polygon","curved"):
        widths=[max(p[k] for p in poly)-min(p[k] for p in poly) for k in (0,1)]
        if any(abs(dim-span)>1e-6 for dim,span in zip((w,d),widths)):
            return [("Envelope dimensions disagree with the custom footprint bounds.","enclosure")]
    issues=[]
    boxes=[]
    for c in design["cells"]:
        half,upright=projected_bounds(design["cell"],c)
        pos=c["positionM"]
        if not _fits(pos,half,upright,poly,enc):
            issues.append((f'{c["id"]} crosses the enclosure wall or lid clearance.',c["id"]))
        boxes.append((pos[0]-half[0],pos[0]+half[0],c,half,upright))
    # Sweep along X. Upright cylinders use circle contacts so true staggered lattices remain valid.
    boxes.sort(key=lambda item:item[0])
    for i,(_,right,c,half,upright) in enumerate(boxes):
        x,y,z=c["positionM"]
        for j in range(i+1,len(boxes)):
            left,_,other,h2,u2=boxes[j]
            if left>=right-EPS:
                break
            x2,y2,z2=other["positionM"]
            if abs(y-y2)>=half[1]+h2[1]-EPS or abs(z-z2)>=half[2]+h2[2]-EPS:
                continue
            if upright and u2 and hypot(x-x2,z-z2)>=half[0]+h2[0]-EPS:
                continue
            issues.append((f'{c["id"]} overlaps {other["id"]} within the collision model.',c["id"]))
            if len(issues)>=12:
                return issues
    return issues[:12]
