"""Build seven two-pose spectator meshes with Blender 4.3.
Run blender -b --factory-startup -P tools/build_crowd.py from the project root.
Coordinates in the packed file are Y-up with the viewer facing +Z.
"""
from pathlib import Path
import math
import struct
import bpy
import bmesh
from mathutils import Vector as V

folder = Path(__file__).resolve().parents[1] / 'web/assets/models'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(folder / 'head.glb'))
model = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
bm = bmesh.new()
bm.from_mesh(model.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -.88], context='VERTS')
bm.to_mesh(model.data)
bm.free()
decimate = model.modifiers.new('Stands LOD', 'DECIMATE')
decimate.ratio = .022
face = model.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
image = bpy.data.images.load(str(folder / 'skin.jpg'))
image.scale(128,128)
pixels = list(image.pixels)
face_colors = {}
for loop in face.loops:
    uv = face.uv_layers.active.data[loop.index].uv
    offset = 4 * (int(uv.x*127) + 128*int(uv.y*127))
    face_colors[loop.vertex_index] = pixels[offset:offset+3]

def rgb(c):
    return tuple(((c>>i)&255)/255 for i in (16,8,0))

def build(style, active):
    verts, colors, triangles = [], [], []
    def add(pos, color):
        verts.append(tuple(pos))
        colors.append(rgb(color) if isinstance(color,int) else color)

    def loft(base, end, profile, color, steps=8):
        a,b=V(base),V(end)
        axis=(b-a).normalized()
        u=V((1,0,0))
        if abs(axis.x)>.96: u=V((0,0,1))
        v=u.cross(axis).normalized()
        u=axis.cross(v).normalized()
        for i,(t,w,d) in enumerate(profile):
            start=len(verts)
            for j in range(steps):
                theta=math.tau*j/steps
                add(a.lerp(b,t)+u*(w*math.sin(theta))+v*(d*math.cos(theta)),color)
                k=start+j
                l=start+(j+1)%steps
                if i: triangles.extend([(k-steps,l-steps,k),(k,l-steps,l)])

    def ball(x,y,z,w,h,d,c):
        loft((x,y-h,z),(x,y+h,z),[(0,0,0),(.23,w*.86,d*.86),(.55,w,d),(.83,w*.74,d*.74),(1,0,0)],c)

    def tube(a,b,start,end,c):
        loft(a,b,[(-.09,0,0),(0,start,start),(.33,start*.98,start*.99),(.96,end,end),(1.07,0,0)],c,7)

    sport,formal,casual,hood,headphones,tee,fan=range(7)
    shirt=[0x154ed6,0x1a2034,0xd93242,0xe4e6ee,0x343442,0x393f49,0xf3f0df][style]
    pants=[0xe5e8ef,0x1a2034,0x425d8f,0x161a2c,0xffbe27,0x787e83,0x1b2c50][style]
    skin=[0xa76e4e,0xe4ae8b,0xba8060,0xdba283,0x734232,0xe0a78b,0x9f623b][style]
    hair=[0x201417,0x452b27,0x221623,0x281918,0x1e1422,0x976347,0x452922][style]
    white=0xf6f4e9
    standing=style in (formal,hood,fan)
    clap=style in (sport,formal,tee,hood)
    hip=.849 if standing else .489
    lean=.052 if standing else .094
    lean+=.035*active
    shoulder=hip+.426
    shoulder_width=.178 if style in (headphones,casual) else .204
    loft((0,hip-.08,0),(0,hip+.529,lean),
         [(0,0,0),(.014,.176,.125),(.11,.173,.114),(.19,.156,.111),(.25,.16,.12),
          (.52,.169,.125),(.75,shoulder_width,.131),(.855,shoulder_width,.111),
          (.92,.157,.095),(1,.064,.06)],shirt,12)
    tube((0,hip+.45,lean),(0,hip+.59,lean),.069,.061,skin)
    if style==hood: ball(0,hip+.475,lean-.081,.14,.093,.105,shirt)
    if style==formal:
        tube((0,hip+.238,lean+.082),(0,hip+.491,lean+.08),.013,.079,white)
        tube((0,hip+.259,lean+.11),(0,hip+.489,lean+.152),.016,.019,0x18253b)
    if style in (sport,casual,fan):
        for sign in (-1,1):
            tube((.082*sign,hip+.375,lean+.11),(0,hip+.302,lean+.119),.018,.014,0xfed24f if style==casual else 0xffffff)
    # Reuse the credited facial scan at a lower resolution, baking UV colors.
    cy=hip+.657+.015*active
    z=lean+.04
    offset=len(verts)
    for v in face.vertices:
        x,depth,y=v.co
        tint=face_colors.get(v.index,[.68,.46,.33])
        add((x*.057,cy+(y-1.6)*.056,z-depth*.056),tuple(min(1,k*v*1.52) for k,v in zip(tint,rgb(skin))))
    for poly in face.polygons: triangles.append(tuple(offset+k for k in poly.vertices))
    ball(0,cy+.078,z-.015,.102,.071,.115,hair)
    ball(0,cy+.023,z-.066,.096,.094,.066,hair)
    if style==casual: ball(0,cy-.087,z-.09,.115,.19,.062,hair)
    if style==sport:
        ball(0,cy+.098,z,.112,.067,.12,shirt)
        ball(0,cy+.064,z+.096,.096,.012,.09,shirt)
    if style==headphones:
        for s in (-1,1):
            ball(s*.1,cy+.105,z-.06,.09,.095,.095,hair)
            ball(s*.104,cy,z,.027,.052,.05,0xe43830)
            ball(s*.046,cy+.005,z+.113,.048,.031,.016,0x211e38)
    for s in (-1,1):
        a=(s*shoulder_width,shoulder,lean)
        if clap:
            b=(s*(.231-.06*active),shoulder-.174,lean+.19)
            c=(s*(.188-.162*active),shoulder+.078,lean+.332)
        elif style==fan or (style==casual and s==1):
            b=(s*(.33+.088*active),shoulder+.19,lean+.107)
            c=(s*(.276+.21*active),shoulder+.448,lean+.144)
        else:
            b=(s*.216,shoulder-.274,lean+.076)
            c=(s*(.134+.045*active),hip+.094,lean+.304)
        tube(a,b,.081,.057,shirt)
        tube(b,c,.058,.04,shirt if standing else skin)
        ball(*c,.036,.078 if clap else .056,.046,skin)
        if clap: ball(c[0]+s*.012,c[1]+.056,c[2],.023,.064,.043,skin)
        knee=(s*.142,hip-(.389 if standing else .004),.065 if standing else .367)
        ankle=(s*.158,.086,.047 if standing else .386+.031*s)
        shorts=style in (tee,sport)
        tube((s*.09,hip,0),knee,.107,.079,pants)
        tube(knee,ankle,.082,.047,skin if shorts else pants)
        if shorts: tube(ankle,V(ankle).lerp(V(knee),.38),.052,.06,white)
        ball(ankle[0],.044,ankle[2]+.043,.068,.039,.136,white if style!=formal else 0x11121c)
        ball(ankle[0],.078,ankle[2]+.035,.066,.05,.129,0x212234 if style!=hood else white)
        if not standing: ball(s*.097,hip-.02,.017,.117,.106,.129,pants)
    return verts,colors,triangles

with (folder/'stands.bin').open('wb') as f:
    for style in range(7):
        a,c,tris=build(style,0)
        b,_,other=build(style,1)
        assert tris==other
        mesh=bpy.data.meshes.new('Spectator')
        mesh.from_pydata(a,[],tris)
        mesh.update()
        assert len(mesh.vertices)==len(b)
        f.write(struct.pack('<HH',len(a),len(tris)))
        for rest,action,col in zip(a,b,c):
            f.write(struct.pack('<6h3Bx',*(round(x*10000) for x in rest+action),*(round(255*x) for x in col)))
        for tri in tris: f.write(struct.pack('<3H',*tri))
