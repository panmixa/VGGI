'use strict';

/*
 * Practical Assignment #1 (Surface Rendering)
 * Variant 13 - Ruled Rotor Cylindroid
 *
 * Parametric equations:
 *     x = (a + b*sin(n*u)) * cos(u) - v*sin(u)
 *     y = (a + b*sin(n*u)) * sin(u) + v*cos(u)
 *     z =  b*cos(n*u)
 *
 *     0 <= u <= 2*PI,   -vMax <= v <= vMax
 *
 * z does not depend on v, so every line u = const is a straight ruling
 * parallel to the plane xOy (that is what makes the surface a cylindroid).
 */

// Surface parameters and the density of the wireframe grid
const surfaceParams = {
    a: 2.0,        // radius of the base circle
    b: 1.0,        // amplitude of the wave
    n: 4,          // number of waves per one revolution
    vMax: 1.0,     // half-length of the straight ruling
    uSteps: 120,   // number of segments along u
    vSteps: 10     // number of segments along v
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


/*
 * Builds the wireframe of the surface.
 *
 * All vertices live in ONE flat array [x0,y0,z0, x1,y1,z1, ...] made of two parts:
 *
 *   1) U polylines: v is fixed, u runs from 0 to 2*PI.
 *      There are (vSteps + 1) polylines, each one has (uSteps + 1) vertices.
 *
 *   2) V polylines: u is fixed, v runs from -vMax to vMax.
 *      There are (uSteps + 1) polylines, each one has (vSteps + 1) vertices.
 *
 * The polylines are stored one after another, so the i-th polyline of a set
 * starts at vertex (offset of the set + i * vertices per polyline).
 */
function CreateSurfaceData(p) {
    const vertices = [];

    const uAt = (i) => 2 * Math.PI * i / p.uSteps;
    const vAt = (j) => -p.vMax + 2 * p.vMax * j / p.vSteps;

    // 1) U polylines
    for (let j = 0; j <= p.vSteps; j++) {
        for (let i = 0; i <= p.uSteps; i++) {
            vertices.push(...RuledRotorCylindroid(uAt(i), vAt(j), p));
        }
    }

    // 2) V polylines
    for (let i = 0; i <= p.uSteps; i++) {
        for (let j = 0; j <= p.vSteps; j++) {
            vertices.push(...RuledRotorCylindroid(uAt(i), vAt(j), p));
        }
    }

    return {
        vertices: vertices,
        uLineCount: p.vSteps + 1,     // how many U polylines
        uLineLength: p.uSteps + 1,    // vertices in one U polyline
        vLineCount: p.uSteps + 1,     // how many V polylines
        vLineLength: p.vSteps + 1     // vertices in one V polyline
    };
}


// Constructor
function Model(name) {
    this.name = name;
    this.iVertexBuffer = gl.createBuffer();

    this.uLineCount = 0;
    this.uLineLength = 0;
    this.vLineCount = 0;
    this.vLineLength = 0;

    // Uploads the wireframe produced by CreateSurfaceData to the GPU
    this.BufferData = function(data) {

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data.vertices), gl.STATIC_DRAW);

        this.uLineCount = data.uLineCount;
        this.uLineLength = data.uLineLength;
        this.vLineCount = data.vLineCount;
        this.vLineLength = data.vLineLength;
    }

    this.BindVertices = function() {

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.vertexAttribPointer(shProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribVertex);
    }

    // The set of U polylines: every polyline is a separate LINE_STRIP
    this.DrawU = function() {
        this.BindVertices();

        for (let k = 0; k < this.uLineCount; k++) {
            gl.drawArrays(gl.LINE_STRIP, k * this.uLineLength, this.uLineLength);
        }
    }

    // The set of V polylines: they are stored right after all U polylines
    this.DrawV = function() {
        this.BindVertices();

        const offset = this.uLineCount * this.uLineLength;

        for (let k = 0; k < this.vLineCount; k++) {
            gl.drawArrays(gl.LINE_STRIP, offset + k * this.vLineLength, this.vLineLength);
        }
    }

    this.Draw = function() {
        this.DrawU();
        this.DrawV();
    }
}
