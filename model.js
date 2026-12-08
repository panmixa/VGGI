'use strict';

/*
 * Practical Assignment #2 (Lighting)
 * Variant 13 - Ruled Rotor Cylindroid
 *              Phong shading, vertex normal = Facet Area Weighted Average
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
    a: 2.0,        // radius of the base circle
    b: 1.0,        // amplitude of the wave
    n: 4,          // number of waves per one revolution
    vMax: 1.0      // half-length of the straight ruling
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
function Vertex(p)
{
    this.p = p;
    this.normal = [0, 0, 0];
    this.triangles = [];    // indices of the triangles adjacent to the vertex
}

// v0, v1, v2: indices of the vertices
function Triangle(v0, v1, v2)
{
    this.v0 = v0;
    this.v1 = v1;
    this.v2 = v2;
    this.normal = [0, 0, 0];   // unit facet normal
    this.area = 0;             // facet area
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
 * Vertex normal as Facet Area Weighted Average:
 *
 *     N = normalize( sum( area_i * n_i ) )
 *
 * where the sum goes over all the facets adjacent to the vertex,
 * n_i is the unit facet normal and area_i is the facet area.
 */
function CalcVertexNormals(vertices, triangles)
{
    for (const vert of vertices) {
        let sum = [0, 0, 0];

        for (const trianInd of vert.triangles) {
            const t = triangles[trianInd];
            sum = m4.addVectors(sum, m4.scaleVector(t.normal, t.area));
        }

        vert.normal = m4.normalize(sum);
    }
}


// Converts arrays of Vertex and Triangle objects into typed arrays for VBOs
function PackData(data, vertices, triangles)
{
    data.verticesF32 = new Float32Array(vertices.length * 3);
    data.normalsF32  = new Float32Array(vertices.length * 3);

    for (let i = 0, len = vertices.length; i < len; i++)
    {
        data.verticesF32[i*3 + 0] = vertices[i].p[0];
        data.verticesF32[i*3 + 1] = vertices[i].p[1];
        data.verticesF32[i*3 + 2] = vertices[i].p[2];

        data.normalsF32[i*3 + 0] = vertices[i].normal[0];
        data.normalsF32[i*3 + 1] = vertices[i].normal[1];
        data.normalsF32[i*3 + 2] = vertices[i].normal[2];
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
 * The surface is closed along u (u = 2*PI is the same line as u = 0),
 * so there are uSteps columns of vertices and the last column of cells
 * is connected back to the first one. Thanks to that the vertices on the
 * seam get their normals from the facets on both sides of the seam.
 *
 * Every column has (vSteps + 1) vertices.
 */
function CreateSurfaceData(data, p, uSteps, vSteps)
{
    let vertices = [];
    let triangles = [];

    for (let i = 0; i < uSteps; i++) {
        const u = 2 * Math.PI * i / uSteps;

        for (let j = 0; j <= vSteps; j++) {
            const v = -p.vMax + 2 * p.vMax * j / vSteps;

            vertices.push(new Vertex(RuledRotorCylindroid(u, v, p)));
        }
    }

    // index of the vertex in column i (wrapped around), row j
    const index = (i, j) => (i % uSteps) * (vSteps + 1) + j;

    for (let i = 0; i < uSteps; i++) {
        for (let j = 0; j < vSteps; j++) {

            //  v3     v2
            //   o --- o
            //   |   / |
            //   | /   |        j (v)
            //   o --- o        ^
            //  v0     v1       +--> i (u)

            const v0 = index(i,     j);
            const v1 = index(i + 1, j);
            const v2 = index(i + 1, j + 1);
            const v3 = index(i,     j + 1);

            AddTriangle(vertices, triangles, v0, v1, v2);
            AddTriangle(vertices, triangles, v0, v2, v3);
        }
    }

    CalcFacetNormals(vertices, triangles);
    CalcVertexNormals(vertices, triangles);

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
            ]));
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
    CalcVertexNormals(vertices, triangles);

    PackData(data, vertices, triangles);
}


// Model Constructor function
function Model(name) {
    this.name = name;
    this.iVertexBuffer = gl.createBuffer();
    this.iNormalBuffer = gl.createBuffer();
    this.iIndexBuffer = gl.createBuffer();
    this.count = 0;

    this.BufferData = function(vertices, normals, indices) {

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, normals, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

        this.count = indices.length;
    }

    this.Draw = function() {

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.vertexAttribPointer(shProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribVertex);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.vertexAttribPointer(shProgram.iAttribNormal, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribNormal);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);

        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    }
}
