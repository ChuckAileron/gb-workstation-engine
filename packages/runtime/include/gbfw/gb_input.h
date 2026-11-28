#ifndef GBFW_INPUT_H
#define GBFW_INPUT_H

typedef enum {
    GB_BUTTON_A, GB_BUTTON_B, GB_BUTTON_START, GB_BUTTON_SELECT,
    GB_BUTTON_UP, GB_BUTTON_DOWN, GB_BUTTON_LEFT, GB_BUTTON_RIGHT,
    GB_BUTTON_COUNT
} GB_Button;

void gb_input_update(void);
void gb_input_set_state(unsigned char button, unsigned char down);
unsigned char gb_input_pressed(GB_Button button);
unsigned char gb_input_released(GB_Button button);
unsigned char gb_input_held(GB_Button button);

#endif
