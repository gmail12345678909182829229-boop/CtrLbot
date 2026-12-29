// Clear liquid glass: what is behind the app, as it is, bent like water at the edge of each pane.
Texture2D behind : register(t0);
SamplerState soft : register(s0);
cbuffer Stage : register(b0) {
    float2 size; float count; float scale;
    float blur; float3 unused;
    float4 box[40];
    float4 round[40];
};

float4 vs(uint i : SV_VertexID) : SV_Position { return float4(i == 1 ? 3 : -1, i == 2 ? -3 : 1, 0, 1); }

float edge(float2 p, float2 half_size, float r) {
    float2 q = abs(p) - half_size + r;
    return length(max(q, 0)) + min(max(q.x, q.y), 0) - r;
}

float3 seen(float2 at) {
    float2 uv = at / size;
    if (blur < .5) return behind.SampleLevel(soft, uv, 0).rgb;
    float3 sum = 0;
    for (int i = 0; i < 24; i++) {
        float a = i * 2.39996, d = sqrt((i + .5) / 24) * blur * scale;
        sum += behind.SampleLevel(soft, uv + float2(cos(a), sin(a)) * d / size, 0).rgb;
    }
    return sum / 24;
}

float4 ps(float4 at : SV_Position) : SV_Target {
    float2 p = at.xy;
    float cover = 0, depth = 0;
    float2 out_ward = 0;
    float2 low = 0, high = 0;
    for (int i = 0; i < (int)count; i++) {
        float2 half_size = box[i].zw / 2, c = box[i].xy + half_size;
        float r = max(round[i].x, 1);
        float d = edge(p - c, half_size, r);
        if (d > .5) continue;
        cover = saturate(.5 - d);
        depth = -d;
        out_ward = normalize(float2(edge(p - c + float2(.5, 0), half_size, r) - edge(p - c - float2(.5, 0), half_size, r), edge(p - c + float2(0, .5), half_size, r) - edge(p - c - float2(0, .5), half_size, r)) + 1e-5);
        low = box[i].xy; high = box[i].xy + box[i].zw;
    }
    if (cover <= 0) return 0;
    // The rim is a quarter of a circle: flat inside, steeper and steeper outwards.
    float rim = 38 * scale, t = saturate(1 - depth / rim);
    float push = 104 * scale * (1 - sqrt(1 - t * t));
    float2 from = clamp(p - out_ward * push, low, high);
    // A white window behind must not draw white lines around the panes: its light is held back, its colours are not.
    float3 c = seen(from);
    float glow = dot(c, float3(.299, .587, .114));
    c = saturate(lerp(glow.xxx, c, 1.35)) * (.5 / max(.5, glow * 1.25));
    return float4(c * cover, cover);
}
