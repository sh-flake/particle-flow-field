# Particle Flow Field

Simplex noise 기반 파티클 플로우 필드 인터랙티브 아트. 수천 개의 파티클이 노이즈 필드를 따라 흐르며 빛나는 궤적을 남깁니다.

> Built with [Claude Code](https://claude.ai/claude-code) (Anthropic Claude)

## Features

- Additive blending으로 파티클이 겹칠수록 빛나는 bloom/glow 효과
- 파티클 수명 시스템 (fade in/out)
- 10가지 색상 팔레트 + 부드러운 전환 애니메이션
- 텍스트 입력 시 글자 윤곽을 따라 파티클 플로우 형성
- 이미지 업로드 시 윤곽선을 따라 파티클 플로우 형성 (Sobel edge detection)
- 마우스 트레일 파티클 스폰
- Vignette 오버레이
- Turbulence 조절

## Getting Started

```bash
npm install
npm run dev
```

### Production Build

```bash
npm run build
npm run preview
```

## Controls

| 입력 | 동작 |
|------|------|
| **Hover** | 파티클 밀어내기 (repel + swirl) |
| **Click / Space** | 색상 팔레트 전환 |
| **Drag** | 파티클 끌어당기기 |
| **R** | 트레일 클리어 |
| **텍스트 입력 + Enter** | 텍스트 윤곽 기반 플로우 필드 생성 |
| **이미지 업로드** | 윤곽선 기반 플로우 필드 생성 |
| **Ctrl+V** | 클립보드 이미지 붙여넣기 |
| **Drag & Drop** | 이미지 드롭으로 업로드 |

하단 슬라이더로 Particles / Speed / Turbulence 조절 가능.

## Stack

Vite + TypeScript + Canvas 2D API
