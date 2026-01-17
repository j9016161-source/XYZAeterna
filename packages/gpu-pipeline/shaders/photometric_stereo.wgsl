// Aeterna Skin Analyzer - Normal Map Generation

struct LightVectors {
    light0: vec3<f32>,  // 0°   (front)
    light1: vec3<f32>,  // 90°  (right)
    light2: vec3<f32>,  // 180° (back)
    light3: vec3<f32>,  // 270° (left)
}

struct PSParams {
    width: u32,
    height: u32,
    ambient_threshold: f32,
}

@group(0) @binding(0) var<uniform> params: PSParams;
@group(0) @binding(1) var<uniform> lights: LightVectors;
@group(0) @binding(2) var frame0: texture_2d<f32>;
@group(0) @binding(3) var frame1: texture_2d<f32>;
@group(0) @binding(4) var frame2: texture_2d<f32>;
@group(0) @binding(5) var frame3: texture_2d<f32>;
@group(0) @binding(6) var normal_output: texture_storage_2d<rgba16float, write>;

fn luminance(color: vec3<f32>) -> f32 {
    return dot(color, vec3<f32>(0.2126, 0.7152, 0.0722));
}

fn solve_normal(i0: f32, i1: f32, i2: f32, i3: f32) -> vec3<f32> {
    // Construct light matrix (4x3)
    // L = [l0, l1, l2, l3]^T
    // I = [i0, i1, i2, i3]^T
    // Solve: I = L * n * albedo (least squares)
    
    // Using simplified 4-light symmetric setup:
    // nx ≈ (i1 - i3) / 2
    // ny ≈ (i0 - i2) / 2  
    // nz derived from constraint |n| = 1
    
    let nx = (i1 - i3) * 0.5;
    let ny = (i0 - i2) * 0.5;
    
    // Ensure valid normal (avoid sqrt of negative)
    let nz_sq = max(1.0 - nx*nx - ny*ny, 0.0001);
    let nz = sqrt(nz_sq);
    
    return normalize(vec3<f32>(nx, ny, nz));
}

@compute @workgroup_size(16, 16, 1)
fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
    let pixel = vec2<i32>(global_id.xy);
    
    if (pixel.x >= i32(params.width) || pixel.y >= i32(params.height)) {
        return;
    }
    
    // Sample all 4 light conditions
    let i0 = luminance(textureLoad(frame0, pixel, 0).rgb);
    let i1 = luminance(textureLoad(frame1, pixel, 0).rgb);
    let i2 = luminance(textureLoad(frame2, pixel, 0).rgb);
    let i3 = luminance(textureLoad(frame3, pixel, 0).rgb);
    
    // Skip low-intensity regions (shadows/speculars)
    let avg_intensity = (i0 + i1 + i2 + i3) * 0.25;
    if (avg_intensity < params.ambient_threshold) {
        textureStore(normal_output, pixel, vec4<f32>(0.5, 0.5, 1.0, 1.0));
        return;
    }
    
    // Compute surface normal
    let normal = solve_normal(i0, i1, i2, i3);
    
    // Encode normal to RGB ([-1,1] → [0,1])
    let encoded = normal * 0.5 + 0.5;
    
    textureStore(normal_output, pixel, vec4<f32>(encoded, 1.0));
}
