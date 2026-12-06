'use strict';

/*
 * Creates a texture and asynchronously loads an image into it.
 *
 * url:          address of the image
 * defaultPixel: RGBA colour the texture is filled with until the image is loaded
 *
 * Images can be turned into textures only when the page is served over HTTP
 * (e.g. by the VS Code Live Server extension): a browser does not let WebGL
 * read the images of a page opened right from the disk (file://).
 */
function LoadTexture(url, defaultPixel)
{
    let texture = gl.createTexture();

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // Fill the texture with a 1x1 pixel as a default image
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(defaultPixel));

    // Asynchronously load an image
    let image = new Image();
    image.crossOrigin = 'anonymous';

    image.addEventListener('load', () => {
        // copy image to texture memory
        gl.bindTexture(gl.TEXTURE_2D, texture);

        // the first row of an image is its top, while t = 0 is the bottom of a texture
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);

        // the textures are 512x512 (power of two), so they can be repeated and mipmapped
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    });

    image.addEventListener('error', () => {
        document.getElementById("message").innerHTML =
            "Could not load the texture <b>" + url + "</b>.<br>" +
            "Open the page through a local web server (e.g. VS Code Live Server), not as a file.";
    });

    image.src = url;

    return texture;
}
