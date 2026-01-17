// Aeterna Skin Analyzer - Color Correction Compute Shader

struct Uniforms {
    lut_size: u32,           // Typically 33 or 65
    input_width: u32,
    input_height: u32,
    gamma: f32,              // Pre-LUT gamma (usually 1/2.2)
}

@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var input_texture: texture_2d<f32>;
@group(0) @binding(2) var lut_texture: texture_3d<f32>;
@group(0) @binding(3) var lut_sampler: sampler;
@group(0) @binding(4) var output_texture: texture_storage_2d<rgba8unorm, write>;

fn apply_gamma(color: vec3<f32>, gamma: f32) -> vec3<f32> {
    return pow(max(color, vec3<f32>(0.0)), vec3<f32>(gamma));
}

@compute @workgroup_size(16, 16, 1)
fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
    let coords = vec2<i32>(global_id.xy);
    
    if (coords.x >= i32(uniforms.input_width) || 
        coords.y >= i32(uniforms.input_height)) {
        return;
    }
    
    // Sample input
    let input_color = textureLoad(input_texture, coords, 0).rgb;
    
    // Apply pre-gamma for LUT lookup
    let gamma_color = apply_gamma(input_color, uniforms.gamma);
    
    // 3D LUT lookup with trilinear interpolation
    let lut_coord = gamma_color * f32(uniforms.lut_size - 1) / f32(uniforms.lut_size);
    let corrected = textureSampleLevel(lut_texture, lut_sampler, lut_coord, 0.0).rgb;
    
    // Output
    textureStore(output_texture, coords, vec4<f32>(corrected, 1.0));
}
