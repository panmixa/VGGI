'use strict';

let gl;                         // The webgl context.
let surface;                    // A surface model
let lightMarker;                // A small sphere drawn at the position of the light source
let pointMarker;                // A small sphere drawn at the point the texture is scaled around
let shProgram;                  // A shader program
let spaceball;                  // A SimpleRotator object that lets the user rotate the view by mouse.

// The light source moves along a circle around the surface (around its z axis)
const lightOrbit = {
    radius: 3.8,    // radius of the circle
    height: 2.0,    // z coordinate of the circle
    speed: 0.8      // angular speed, radians per second
};

// The point the texture is scaled around. It lives in the (u, v) space of the surface
// and is moved with the keyboard: A / D along u, W / S along v
const texPoint = {
    u: 0.6,         // 0 <= u <= 2*PI
    v: 0.0,         // -vMax <= v <= vMax
    uSpeed: 0.8,    // how fast the point moves along u, units of u per second
    vSpeed: 0.6     // how fast the point moves along v, units of v per second
};

// How many times the texture is enlarged around the point (set by the slider)
let texScale = 1.0;

// Codes of the keys that are held down at the moment
let pressedKeys = {};

// Time of the previous frame, milliseconds
let lastTime = 0;

function deg2rad(angle) {
    return angle * Math.PI / 180;
}


// Constructor
function ShaderProgram(name, program) {

    this.name = name;
    this.prog = program;

    // Location of the attribute variable in the shader program.
    this.iAttribVertex = -1;
    // Location of the attribute with a vertex normal.
    this.iAttribNormal = -1;
    // Location of the attribute with a vertex tangent.
    this.iAttribTangent = -1;
    // Location of the texture coordinate attribute variable in the shader program.
    this.iAttribTexCoords = -1;
    // Location of the uniform specifying a color for the primitive.
    this.iColor = -1;
    // Location of the uniform matrix representing the combined transformation.
    this.iModelViewProjectionMatrix = -1;
    // Location of the uniform matrix transforming vertices to the eye space.
    this.iModelViewMatrix = -1;
    // Location of the uniform matrix transforming normals to the eye space.
    this.iNormalMatrix = -1;
    // Location of the uniform with the position of the light source (eye space).
    this.iLightPosition = -1;
    // Location of the uniform that turns the illumination on and off.
    this.iUseLighting = -1;
    // Location of the TMU0 (diffuse texture)
    this.iTMU0 = -1;
    // Location of the TMU1 (specular texture)
    this.iTMU1 = -1;
    // Location of the TMU2 (normal texture)
    this.iTMU2 = -1;
    // Location of the uniform matrix transforming the texture coordinates.
    this.iTexMatrix = -1;

    this.Use = function() {
        gl.useProgram(this.prog);
    }
}


// Sends the matrices of the object that is about to be drawn to the shader program
function setMatrices(projection, modelView) {
    /* Multiply the projection matrix times the modelview matrix to give the
       combined transformation matrix, and send that to the shader program. */
    let modelViewProjection = m4.multiply(projection, modelView);

    /* Normals are transformed by the inverse transpose of the modelview matrix */
    let normalMatrix = m4.transpose(m4.inverse(modelView));

    gl.uniformMatrix4fv(shProgram.iModelViewProjectionMatrix, false, modelViewProjection);
    gl.uniformMatrix4fv(shProgram.iModelViewMatrix, false, modelView);
    gl.uniformMatrix4fv(shProgram.iNormalMatrix, false, normalMatrix);
}


/* 3x3 matrices of 2D transformations in homogeneous coordinates.
 * The elements are stored column by column, as WebGL expects.
 */
function mat3Translation(tx, ty) {
    return [ 1,  0,  0,
             0,  1,  0,
             tx, ty, 1 ];
}

function mat3Scaling(sx, sy) {
    return [ sx, 0,  0,
             0,  sy, 0,
             0,  0,  1 ];
}

// The product a * b
function mat3Multiply(a, b) {
    let result = new Array(9);

    for (let col = 0; col < 3; col++) {
        for (let row = 0; row < 3; row++) {
            result[col*3 + row] = a[0*3 + row] * b[col*3 + 0] +
                                  a[1*3 + row] * b[col*3 + 1] +
                                  a[2*3 + row] * b[col*3 + 2];
        }
    }

    return result;
}


/* Texture coordinates of the point (u, v) of the surface.
 * It is the same mapping that CreateSurfaceData uses for the vertices.
 */
function texCoordsOfPoint(u, v) {
    return [
        surfaceParams.texRepeatU * u / (2 * Math.PI),
        surfaceParams.texRepeatV * (v + surfaceParams.vMax) / (2 * surfaceParams.vMax)
    ];
}


/* Scaling of the texture coordinates around the point p:
 *
 *     M = T(p) * S(k) * T(-p)
 *
 * T(-p) moves the point to the origin, S(k) scales the coordinates
 * and T(p) moves the point back, so the point itself stays where it was.
 *
 * To make the texture image texScale times bigger the texture
 * coordinates have to be scaled by k = 1 / texScale.
 */
function getTexMatrix() {
    let p = texCoordsOfPoint(texPoint.u, texPoint.v);
    let k = 1 / texScale;

    return mat3Multiply(mat3Translation(p[0], p[1]),
           mat3Multiply(mat3Scaling(k, k),
                        mat3Translation(-p[0], -p[1])));
}


/* Draws the textured surface lit by a single point light source,
 * a small sphere that shows where the light source is and
 * a small sphere that shows the point the texture is scaled around.
 */
function draw(time) {
    gl.clearColor(0,0,0,1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    /* Set the values of the projection transformation (single point perspective) */
    let projection = m4.perspective(Math.PI/8, 1, 6, 14);

    /* Get the view matrix from the SimpleRotator object.*/
    let modelView = spaceball.getViewMatrix();

    let rotateToPointZero = m4.axisRotation([0.707,0.707,0], 0.7);
    let translateToPointZero = m4.translation(0,0,-10);

    /* The surface is bigger than the view volume, so it is scaled down to fit */
    let scaleToFit = m4.scaling(0.4, 0.4, 0.4);

    let matAccum0 = m4.multiply(rotateToPointZero, m4.multiply(modelView, scaleToFit) );
    let matAccum1 = m4.multiply(translateToPointZero, matAccum0 );

    /* Position of the light source on its circle, in the coordinates of the surface */
    let angle = lightOrbit.speed * (time || 0) / 1000;
    let lightWorld = [
        lightOrbit.radius * Math.cos(angle),
        lightOrbit.radius * Math.sin(angle),
        lightOrbit.height
    ];

    /* The illumination is calculated in the eye space, so the coordinates of the
       light source are multiplied by the modelview matrix before going to the GPU */
    let lightEye = m4.transformPoint(matAccum1, lightWorld);
    gl.uniform3fv(shProgram.iLightPosition, lightEye);

    /* Numbers of the texture mapping units the samplers read from */
    gl.uniform1i(shProgram.iTMU0, 0);
    gl.uniform1i(shProgram.iTMU1, 1);
    gl.uniform1i(shProgram.iTMU2, 2);

    /* The surface */
    setMatrices(projection, matAccum1);
    gl.uniformMatrix3fv(shProgram.iTexMatrix, false, getTexMatrix());
    gl.uniform1i(shProgram.iUseLighting, 1);
    surface.Draw();

    /* The light source marker: moved to the position of the light, not lit */
    let lightMatrix = m4.multiply(matAccum1, m4.translation(lightWorld[0], lightWorld[1], lightWorld[2]));

    setMatrices(projection, lightMatrix);
    gl.uniform1i(shProgram.iUseLighting, 0);
    gl.uniform4fv(shProgram.iColor, [1, 1, 1, 1]);
    lightMarker.Draw();

    /* The marker of the point the texture is scaled around:
       moved to the point (u, v) of the surface, not lit */
    let pointWorld = RuledRotorCylindroid(texPoint.u, texPoint.v, surfaceParams);
    let pointMatrix = m4.multiply(matAccum1, m4.translation(pointWorld[0], pointWorld[1], pointWorld[2]));

    setMatrices(projection, pointMatrix);
    gl.uniform4fv(shProgram.iColor, [0.2, 1, 0.2, 1]);
    pointMarker.Draw();
}


/* Moves the point along the (u, v) space of the surface while the keys are held down:
 * A / D - along u, W / S - along v. The point does not leave the surface.
 * dt: time passed since the previous frame, seconds
 */
function movePoint(dt) {
    if (pressedKeys["KeyA"]) texPoint.u -= texPoint.uSpeed * dt;
    if (pressedKeys["KeyD"]) texPoint.u += texPoint.uSpeed * dt;
    if (pressedKeys["KeyS"]) texPoint.v -= texPoint.vSpeed * dt;
    if (pressedKeys["KeyW"]) texPoint.v += texPoint.vSpeed * dt;

    texPoint.u = Math.min(Math.max(texPoint.u, 0), 2 * Math.PI);
    texPoint.v = Math.min(Math.max(texPoint.v, -surfaceParams.vMax), surfaceParams.vMax);

    document.getElementById("pointValue").textContent =
        "u = " + texPoint.u.toFixed(2) + ", v = " + texPoint.v.toFixed(2);
}


/* Redraws the scene every frame to make the light source and the point move */
function animate(time) {
    let dt = Math.min((time - lastTime) / 1000, 0.1);
    lastTime = time;

    movePoint(dt);
    draw(time);
    window.requestAnimationFrame(animate);
}


/* (Re)builds the surface using the granularity set by the sliders */
function updateSurface() {
    let uSteps = parseInt(document.getElementById("uGranularity").value);
    let vSteps = parseInt(document.getElementById("vGranularity").value);

    document.getElementById("uGranularityValue").textContent = uSteps;
    document.getElementById("vGranularityValue").textContent = vSteps;

    let data = {};

    CreateSurfaceData(data, surfaceParams, uSteps, vSteps);

    surface.BufferData(data);
}


/* Reads the scale of the texture set by the slider */
function updateTexScale() {
    texScale = parseFloat(document.getElementById("texScale").value);

    document.getElementById("texScaleValue").textContent = texScale.toFixed(2);
}


/* Initialize the WebGL context. Called from init() */
function initGL() {
    let prog = createProgram( gl, vertexShaderSource, fragmentShaderSource );

    shProgram = new ShaderProgram('Basic', prog);
    shProgram.Use();

    shProgram.iAttribVertex              = gl.getAttribLocation(prog, "vertex");
    shProgram.iAttribNormal              = gl.getAttribLocation(prog, "normal");
    shProgram.iAttribTangent             = gl.getAttribLocation(prog, "tangent");
    shProgram.iAttribTexCoords           = gl.getAttribLocation(prog, "tex");
    shProgram.iModelViewProjectionMatrix = gl.getUniformLocation(prog, "ModelViewProjectionMatrix");
    shProgram.iModelViewMatrix           = gl.getUniformLocation(prog, "ModelViewMatrix");
    shProgram.iNormalMatrix              = gl.getUniformLocation(prog, "NormalMatrix");
    shProgram.iColor                     = gl.getUniformLocation(prog, "color");
    shProgram.iLightPosition             = gl.getUniformLocation(prog, "lightPosition");
    shProgram.iUseLighting               = gl.getUniformLocation(prog, "useLighting");
    shProgram.iTMU0                      = gl.getUniformLocation(prog, "iTMU0");
    shProgram.iTMU1                      = gl.getUniformLocation(prog, "iTMU1");
    shProgram.iTMU2                      = gl.getUniformLocation(prog, "iTMU2");
    shProgram.iTexMatrix                 = gl.getUniformLocation(prog, "TexMatrix");

    surface = new Model('Surface');
    updateSurface();

    /* Until an image is loaded its texture is one pixel: grey for the diffuse and
       specular textures, the "straight up" normal (0, 0, 1) for the normal texture */
    surface.idTextureDiffuse  = LoadTexture("./textures/diffuse.png",  [128, 128, 128, 255]);
    surface.idTextureSpecular = LoadTexture("./textures/specular.png", [128, 128, 128, 255]);
    surface.idTextureNormal   = LoadTexture("./textures/normal.png",   [128, 128, 255, 255]);

    let data = {};

    CreateSphereData(data, 0.12, 16, 8);

    lightMarker = new Model('Light');
    lightMarker.BufferData(data);

    data = {};

    CreateSphereData(data, 0.10, 16, 8);

    pointMarker = new Model('Point');
    pointMarker.BufferData(data);

    gl.enable(gl.DEPTH_TEST);
}


/* Creates a program for use in the WebGL context gl, and returns the
 * identifier for that program.  If an error occurs while compiling or
 * linking the program, an exception of type Error is thrown.  The error
 * string contains the compilation or linking error.  If no error occurs,
 * the program identifier is the return value of the function.
 * The second and third parameters are strings that contain the
 * source code for the vertex shader and for the fragment shader.
 */
function createProgram(gl, vShader, fShader) {
    let vsh = gl.createShader( gl.VERTEX_SHADER );
    gl.shaderSource(vsh,vShader);
    gl.compileShader(vsh);
    if ( ! gl.getShaderParameter(vsh, gl.COMPILE_STATUS) ) {
        throw new Error("Error in vertex shader:  " + gl.getShaderInfoLog(vsh));
     }
    let fsh = gl.createShader( gl.FRAGMENT_SHADER );
    gl.shaderSource(fsh, fShader);
    gl.compileShader(fsh);
    if ( ! gl.getShaderParameter(fsh, gl.COMPILE_STATUS) ) {
       throw new Error("Error in fragment shader:  " + gl.getShaderInfoLog(fsh));
    }
    let prog = gl.createProgram();
    gl.attachShader(prog,vsh);
    gl.attachShader(prog, fsh);
    gl.linkProgram(prog);
    if ( ! gl.getProgramParameter( prog, gl.LINK_STATUS) ) {
       throw new Error("Link error in program:  " + gl.getProgramInfoLog(prog));
    }
    return prog;
}


/**
 * initialization function that will be called when the page has loaded
 */
function init() {
    let canvas;
    try {
        canvas = document.getElementById("webglcanvas");
        gl = canvas.getContext("webgl");
        if ( ! gl ) {
            throw "Browser does not support WebGL";
        }
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not get a WebGL graphics context.</p>";
        return;
    }
    try {
        initGL();  // initialize the WebGL graphics context
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not initialize the WebGL graphics context: " + e + "</p>";
        return;
    }

    /* The scene is redrawn every frame by animate(), no redraw callback is needed */
    spaceball = new TrackballRotator(canvas, null, 0);

    document.getElementById("uGranularity").addEventListener("input", updateSurface);
    document.getElementById("vGranularity").addEventListener("input", updateSurface);

    document.getElementById("texScale").addEventListener("input", updateTexScale);
    updateTexScale();

    /* event.code is the physical key, so the control does not depend on the keyboard layout */
    window.addEventListener("keydown", (event) => { pressedKeys[event.code] = true;  });
    window.addEventListener("keyup",   (event) => { pressedKeys[event.code] = false; });
    window.addEventListener("blur",    ()      => { pressedKeys = {}; });

    window.requestAnimationFrame(animate);
}
