'use strict';

/*
 * Calculation and Graphics Work (Operations on texture coordinates)
 * Variant 13 - Ruled Rotor Cylindroid
 *              Phong shading, vertex normal = Facet Area Weighted Average,
 *              Gram-Schmidt orthogonalization gives priority to the tangent,
 *              scaling of the texture around a user specified point
 *
 * Parametric equations:
 *     x = (a + b*sin(n*u)) * cos(u) - v*sin(u)
 *     y = (a + b*sin(n*u)) * sin(u) + v*cos(u)
 *     z =  b*cos(n*u)
 *
 *     0 <= u <= 2*PI,   -vMax <= v <= vMax
 */

// Surface parameters
const surfaceParams = {
    a: 2.0,          // radius of the base circle
    b: 1.0,          // amplitude of the wave
    n: 4,            // number of waves per one revolution
    vMax: 1.0,       // half-length of the straight ruling
    texRepeatU: 14,  // how many times the texture is repeated along u
    texRepeatV: 1    // how many times the texture is repeated along v
};


// A point of the surface for the given (u, v)
function RuledRotorCylindroid(u, v, p) {
    const r = p.a + p.b * Math.sin(p.n * u);

    return [
        r * Math.cos(u) - v * Math.sin(u),
        r * Math.sin(u) + v * Math.cos(u),
        p.b * Math.cos(p.n * u)
    ];
}


// p: an array of xyz vertex coords
// t: an array of uv tex coords
function Vertex(p, t)
{
    this.p = p;
    this.t = t;
    this.normal = [0, 0, 0];
    this.tangent = [0, 0, 0];
    this.triangles = [];    // indices of the triangles adjacent to the vertex
}

// v0, v1, v2: indices of the vertices
function Triangle(v0, v1, v2)
{
    this.v0 = v0;
    this.v1 = v1;
    this.v2 = v2;
    this.normal = [0, 0, 0];    // unit facet normal
    this.tangent = [0, 0, 0];   // unit facet tangent
    this.area = 0;              // facet area
}


// Adds a triangle and registers it in all three of its vertices
function AddTriangle(vertices, triangles, v0, v1, v2)
{
    const trianInd = triangles.length;

    triangles.push(new Triangle(v0, v1, v2));

    vertices[v0].triangles.push(trianInd);
    vertices[v1].triangles.push(trianInd);
    vertices[v2].triangles.push(trianInd);
}


/*
 * Facet normal and facet area of every triangle.
 *
 * The cross product of two edges is perpendicular to the facet
 * and its length equals the doubled area of the triangle.
 */
function CalcFacetNormals(vertices, triangles)
{
    for (const t of triangles) {
        const p0 = vertices[t.v0].p;
        const p1 = vertices[t.v1].p;
        const p2 = vertices[t.v2].p;

        const c = m4.cross(m4.subtractVectors(p1, p0), m4.subtractVectors(p2, p0));
        const len = m4.length(c);

        t.area = 0.5 * len;
        t.normal = (len > 0) ? m4.scaleVector(c, 1 / len) : [0, 0, 0];
    }
}


/*
 * Facet tangent of every triangle: the direction in which
 * the first texture coordinate (s) grows along the facet.
 *
 * The edges of a triangle can be written through the tangent T and the bitangent B:
 *
 *     e1 = ds1 * T + dt1 * B
 *     e2 = ds2 * T + dt2 * B
 *
 * Solving the system for T gives:
 *
 *     T = (e1 * dt2 - e2 * dt1) / (ds1 * dt2 - ds2 * dt1)
 */
function CalcFacetTangents(vertices, triangles)
{
    for (const t of triangles) {
        const p0 = vertices[t.v0].p;
        const p1 = vertices[t.v1].p;
        const p2 = vertices[t.v2].p;

        const t0 = vertices[t.v0].t;
        const t1 = vertices[t.v1].t;
        const t2 = vertices[t.v2].t;

        const e1 = m4.subtractVectors(p1, p0);
        const e2 = m4.subtractVectors(p2, p0);

        const ds1 = t1[0] - t0[0], dt1 = t1[1] - t0[1];
        const ds2 = t2[0] - t0[0], dt2 = t2[1] - t0[1];

        const det = ds1 * dt2 - ds2 * dt1;

        if (det !== 0) {
            const tan = m4.subtractVectors(m4.scaleVector(e1, dt2), m4.scaleVector(e2, dt1));
            t.tangent = m4.normalize(m4.scaleVector(tan, 1 / det));
        }
        else {
            t.tangent = [0, 0, 0];
        }
    }
}


/*
 * Vertex normal and vertex tangent as Facet Area Weighted Average:
 *
 *     N = normalize( sum( area_i * n_i ) )
 *     T = normalize( sum( area_i * t_i ) )
 *
 * where the sum goes over all the facets adjacent to the vertex,
 * n_i and t_i are the unit facet normal and tangent, area_i is the facet area.
 *
 * seam: pairs of indices of the vertices that have the same position but
 * different texture coordinates. Such vertices share their facets, otherwise
 * the lighting would have a visible break along the seam.
 */
function CalcVertexNormalsAndTangents(vertices, triangles, seam)
{
    for (const vert of vertices) {
        let sumN = [0, 0, 0];
        let sumT = [0, 0, 0];

        for (const trianInd of vert.triangles) {
            const t = triangles[trianInd];
            sumN = m4.addVectors(sumN, m4.scaleVector(t.normal,  t.area));
            sumT = m4.addVectors(sumT, m4.scaleVector(t.tangent, t.area));
        }

        vert.normal  = sumN;
        vert.tangent = sumT;
    }

    for (const [i0, i1] of seam) {
        const sumN = m4.addVectors(vertices[i0].normal,  vertices[i1].normal);
        const sumT = m4.addVectors(vertices[i0].tangent, vertices[i1].tangent);

        vertices[i0].normal  = sumN;
        vertices[i1].normal  = sumN;
        vertices[i0].tangent = sumT;
        vertices[i1].tangent = sumT;
    }

    for (const vert of vertices) {
        vert.normal  = m4.normalize(vert.normal);
        vert.tangent = m4.normalize(vert.tangent);
    }
}


// Converts arrays of Vertex and Triangle objects into typed arrays for VBOs
function PackData(data, vertices, triangles)
{
    data.verticesF32  = new Float32Array(vertices.length * 3);
    data.normalsF32   = new Float32Array(vertices.length * 3);
    data.tangentsF32  = new Float32Array(vertices.length * 3);
    data.texcoordsF32 = new Float32Array(vertices.length * 2);

    for (let i = 0, len = vertices.length; i < len; i++)
    {
        data.verticesF32[i*3 + 0] = vertices[i].p[0];
        data.verticesF32[i*3 + 1] = vertices[i].p[1];
        data.verticesF32[i*3 + 2] = vertices[i].p[2];

        data.normalsF32[i*3 + 0] = vertices[i].normal[0];
        data.normalsF32[i*3 + 1] = vertices[i].normal[1];
        data.normalsF32[i*3 + 2] = vertices[i].normal[2];

        data.tangentsF32[i*3 + 0] = vertices[i].tangent[0];
        data.tangentsF32[i*3 + 1] = vertices[i].tangent[1];
        data.tangentsF32[i*3 + 2] = vertices[i].tangent[2];

        data.texcoordsF32[i*2 + 0] = vertices[i].t[0];
        data.texcoordsF32[i*2 + 1] = vertices[i].t[1];
    }

    data.indicesU16 = new Uint16Array(triangles.length * 3);

    for (let i = 0, len = triangles.length; i < len; i++)
    {
        data.indicesU16[i*3 + 0] = triangles[i].v0;
        data.indicesU16[i*3 + 1] = triangles[i].v1;
        data.indicesU16[i*3 + 2] = triangles[i].v2;
    }
}


/*
 * Builds the surface as an indexed triangle mesh.
 *
 * uSteps: number of segments along u (granularity over U)
 * vSteps: number of segments along v (granularity over V)
 *
 * There are (uSteps + 1) columns with (vSteps + 1) vertices each.
 *
 * Texture coordinates: s runs along u and t runs along v.
 *
 * The surface is closed along u, so the last column (u = 2*PI) has the same
 * positions as the first one (u = 0), but different texture coordinates.
 * These pairs of vertices form the seam.
 */
function CreateSurfaceData(data, p, uSteps, vSteps)
{
    let vertices = [];
    let triangles = [];

    for (let i = 0; i <= uSteps; i++) {
        const u = 2 * Math.PI * i / uSteps;
        const s = p.texRepeatU * i / uSteps;

        for (let j = 0; j <= vSteps; j++) {
            const v = -p.vMax + 2 * p.vMax * j / vSteps;
            const t = p.texRepeatV * j / vSteps;

            vertices.push(new Vertex(RuledRotorCylindroid(u, v, p), [s, t]));
        }
    }

    // index of the vertex in column i, row j
    const index = (i, j) => i * (vSteps + 1) + j;

    for (let i = 0; i < uSteps; i++) {
        for (let j = 0; j < vSteps; j++) {

            //  v3     v2
            //   o --- o
            //   |   / |
            //   | /   |        j (v, t)
            //   o --- o        ^
            //  v0     v1       +--> i (u, s)

            const v0 = index(i,     j);
            const v1 = index(i + 1, j);
            const v2 = index(i + 1, j + 1);
            const v3 = index(i,     j + 1);

            AddTriangle(vertices, triangles, v0, v1, v2);
            AddTriangle(vertices, triangles, v0, v2, v3);
        }
    }

    let seam = [];
    for (let j = 0; j <= vSteps; j++) {
        seam.push([index(0, j), index(uSteps, j)]);
    }

    CalcFacetNormals(vertices, triangles);
    CalcFacetTangents(vertices, triangles);
    CalcVertexNormalsAndTangents(vertices, triangles, seam);

    PackData(data, vertices, triangles);
}


// A small sphere that shows where the light source is
function CreateSphereData(data, radius, segments, rings)
{
    let vertices = [];
    let triangles = [];

    for (let i = 0; i <= rings; i++) {
        const theta = Math.PI * i / rings;

        for (let j = 0; j <= segments; j++) {
            const phi = 2 * Math.PI * j / segments;

            vertices.push(new Vertex([
                radius * Math.sin(theta) * Math.cos(phi),
                radius * Math.sin(theta) * Math.sin(phi),
                radius * Math.cos(theta)
            ], [j / segments, i / rings]));
        }
    }

    const index = (i, j) => i * (segments + 1) + j;

    for (let i = 0; i < rings; i++) {
        for (let j = 0; j < segments; j++) {
            AddTriangle(vertices, triangles, index(i, j), index(i + 1, j), index(i + 1, j + 1));
            AddTriangle(vertices, triangles, index(i, j), index(i + 1, j + 1), index(i, j + 1));
        }
    }

    CalcFacetNormals(vertices, triangles);
    CalcFacetTangents(vertices, triangles);
    CalcVertexNormalsAndTangents(vertices, triangles, []);

    PackData(data, vertices, triangles);
}


// Model Constructor function
function Model(name) {
    this.name = name;
    this.iVertexBuffer    = gl.createBuffer();
    this.iNormalBuffer    = gl.createBuffer();
    this.iTangentBuffer   = gl.createBuffer();
    this.iTexCoordsBuffer = gl.createBuffer();
    this.iIndexBuffer     = gl.createBuffer();
    this.count = 0;

    // Identifiers of the textures
    this.idTextureDiffuse  = null;
    this.idTextureSpecular = null;
    this.idTextureNormal   = null;

    // data: the object filled by PackData
    this.BufferData = function(data) {

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data.verticesF32, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data.normalsF32, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTangentBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data.tangentsF32, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTexCoordsBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data.texcoordsF32, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indicesU16, gl.STATIC_DRAW);

        this.count = data.indicesU16.length;
    }

    this.Draw = function() {

        // TMU0: diffuse texture, TMU1: specular texture, TMU2: normal texture
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.idTextureDiffuse);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.idTextureSpecular);

        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.idTextureNormal);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.vertexAttribPointer(shProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribVertex);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.vertexAttribPointer(shProgram.iAttribNormal, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribNormal);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTangentBuffer);
        gl.vertexAttribPointer(shProgram.iAttribTangent, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribTangent);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTexCoordsBuffer);
        gl.vertexAttribPointer(shProgram.iAttribTexCoords, 2, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribTexCoords);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);

        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    }
}
