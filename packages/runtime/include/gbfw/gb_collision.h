#ifndef GBFW_COLLISION_H
#define GBFW_COLLISION_H

typedef struct { int x; int y; unsigned char width; unsigned char height; } GB_Rect;
unsigned char gb_collision_aabb(const GB_Rect *a, const GB_Rect *b);

#endif
