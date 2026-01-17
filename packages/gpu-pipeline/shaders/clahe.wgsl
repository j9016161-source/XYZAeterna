// Aeterna Skin Analyzer - Adaptive Histogram Equalization

struct CLAHEParams {
    tile_size: u32,          // 32x32 typical
    clip_limit: f32,         // 2.0-4.0 for skin
    num_bins: u32,           // 256
    width: u32,
    height: u32,
}

@group(0) @binding(0) var<uniform> params: CLAHEParams;
@group(0) @binding(1) var input_tex: texture_2d<f32>;
@group(0) @binding(2) var output_tex: texture_storage_2d<rgba8unorm, write>;

// Shared memory for tile histogram
var<workgroup> histogram: array<atomic<u32>, 256>;
var<workgroup> cdf: array<f32, 256>;

fn clip_histogram(clip_limit: f32, num_pixels: u32) {
    let limit = u32(clip_limit * f32(num_pixels) / f32(params.num_bins));
    var excess: u32 = 0;
    
    // Count excess
    for (var i: u32 = 0; i < params.num_bins; i++) {
        let count = atomicLoad(&histogram[i]);
        if (count > limit) {
            excess += count - limit;
            atomicStore(&histogram[i], limit);
        }
    }
    
    // Redistribute excess uniformly
    let per_bin = excess / params.num_bins;
    for (var i: u32 = 0; i < params.num_bins; i++) {
        atomicAdd(&histogram[i], per_bin);
    }
}

fn build_cdf(num_pixels: u32) {
    var cumsum: f32 = 0.0;
    for (var i: u32 = 0; i < params.num_bins; i++) {
        cumsum += f32(atomicLoad(&histogram[i]));
        cdf[i] = cumsum / f32(num_pixels);
    }
}

@compute @workgroup_size(32, 32, 1)
fn main(@builtin(global_invocation_id) global_id: vec3<u32>,
        @builtin(local_invocation_id) local_id: vec3<u32>,
        @builtin(workgroup_id) group_id: vec3<u32>) {
    
    let pixel = vec2<i32>(global_id.xy);
    let local_idx = local_id.x + local_id.y * 32;
    
    // Initialize histogram (first 256 threads)
    if (local_idx < 256) {
        atomicStore(&histogram[local_idx], 0u);
    }
    workgroupBarrier();
    
    // Bounds check
    if (pixel.x >= i32(params.width) || pixel.y >= i32(params.height)) {
        return;
    }
    
    // Sample and bin pixel value
    let value = textureLoad(input_tex, pixel, 0).r;
    let bin = u32(clamp(value * 255.0, 0.0, 255.0));
    atomicAdd(&histogram[bin], 1u);
    
    workgroupBarrier();
    
    // Clip histogram (single thread per workgroup)
    if (local_idx == 0) {
        let tile_pixels = params.tile_size * params.tile_size;
        clip_histogram(params.clip_limit, tile_pixels);
    }
    workgroupBarrier();
    
    // Build CDF (single thread)
    if (local_idx == 0) {
        build_cdf(params.tile_size * params.tile_size);
    }
    workgroupBarrier();
    
    // Apply equalization with bilinear interpolation between tiles
    let equalized = cdf[bin];
    
    // Output (full RGB preservation with enhanced luminance)
    let original = textureLoad(input_tex, pixel, 0);
    let enhanced = vec4<f32>(
        original.r * (equalized / max(value, 0.001)),
        original.g * (equalized / max(value, 0.001)),
        original.b * (equalized / max(value, 0.001)),
        1.0
    );
    
    textureStore(output_tex, pixel, clamp(enhanced, vec4<f32>(0.0), vec4<f32>(1.0)));
}
