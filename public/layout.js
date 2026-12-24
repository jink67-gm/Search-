// Each horizontal strip runs from north to south, with its own west and east
// shoreline. Rails, paving, radar and the server use these same metre values.
function layout(rows) {
  const edges = []
  function line(x,z,u,v) {
    if (x===u && z===v) return
    edges.push({kind:'rail', x:400+10*(x+u), y:274+10*(z+v),
      w:10*Math.abs(x-u) || 4, d:10*Math.abs(z-v) || 4})
  }
  rows.forEach(([n,s,l,r],i) => {
    line(l,n,l,s)
    line(r,n,r,s)
    if (!i) line(l,n,r,n)
    else {
      line(rows[i-1][2],n,l,n)
      line(rows[i-1][3],n,r,n)
    }
    if (i===rows.length-1) line(l,s,r,s)
  })
  function contains(x,z) {
    return rows.some(([n,s,l,r])=>z>=n && z<=s && x>=l && x<=r)
  }
  // Correct spawns and crowd pushes without snapping across a concave corner.
  const insets = new Map()
  function keep(a,pad) {
    // Split at every place the front or back of the body crosses a seam.
    // The available width is the intersection of the strips it touches.
    const d = pad+4
    if (!insets.has(d)) {
      const cuts = [...new Set(rows.flatMap(([n,s])=>[n*20-d,n*20+d,s*20-d,s*20+d]))].sort((a,b)=>a-b)
      const spans = []
      for (let i=1;i<cuts.length-2;i++) {
        const y = (cuts[i]+cuts[i+1])/2
        const bands = rows.filter(([n,s])=>n*20<y+d && s*20>y-d)
        const left = Math.max(...bands.map(b=>b[2]))*20+d
        const right = Math.min(...bands.map(b=>b[3]))*20-d
        spans.push([274+cuts[i],274+cuts[i+1],400+left,400+right])
      }
      insets.set(d,spans)
    }
    let best=Infinity, bx, by
    for (const [n,s,l,r] of insets.get(d)) {
      const x = Math.min(r,Math.max(l,a.x))
      const y = Math.min(s,Math.max(n,a.y))
      const dist = (x-a.x)**2+(y-a.y)**2
      if (!dist) return
      if (dist<best) {best=dist; bx=x; by=y}
    }
    a.x=bx
    a.y=by
  }
  return {rows,edges,contains,keep}
}
export const port = layout([
  [-40,-32,-36,36],[-32,-12,-52,52],[-12,12,-64,64],
  [12,32,-52,52],[32,40,-36,36],
])
export const moon = layout([
  [-40,-34,-24,30],[-34,-30,-54,62],[-30,-6,-62,64],
  [-6,10,-64,64],[10,24,-60,62],[24,34,-54,60],[34,40,-22,46],
])
export const candy = layout([
  [-40,-36,-34,18],[-36,-24,-62,60],[-24,-12,-64,64],
  [-12,-4,-54,46],[-4,4,-64,64],[4,12,-46,54],[12,24,-64,64],[24,36,-60,62],[36,40,-18,34],
])
export const plaza = layout([
  [-20,-16,-16,16],[-16,-12,-28,28],[-12,8,-34,34],
  [8,16,-28,28],[16,20,-16,16],
])
