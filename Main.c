// ==========================================================
// PolypoidGTA - PSP - FIXED & STABLE VERSION
// ==========================================================
#include <pspkernel.h>
#include <pspdisplay.h>
#include <pspgu.h>
#include <pspgum.h>
#include <pspctrl.h>
#include <pspdebug.h>
#include <stdio.h>
#include <math.h>
#include <stdlib.h>

PSP_MODULE_INFO("PolypoidGTA", 0, 1, 0);
PSP_MAIN_THREAD_ATTR(THREAD_ATTR_USER | THREAD_ATTR_VFPU);
PSP_HEAP_SIZE_KB(-1024);

// Proper display list required by sceGuStart (prevents instant crash)
static unsigned int __attribute__((aligned(16))) gulist[262144];

// Exit callback so the PSP HOME button works properly
int exit_callback(int arg1, int arg2, void *common) {
    sceKernelExitGame();
    return 0;
}

int CallbackThread(SceSize args, void *argp) {
    int cbid = sceKernelCreateCallback("Exit Callback", exit_callback, NULL);
    sceKernelRegisterExitCallback(cbid);
    sceKernelSleepThreadCB();
    return 0;
}

int SetupCallbacks(void) {
    int thid = sceKernelCreateThread("update_thread", CallbackThread, 0x11, 0xFA0, 0, 0);
    if (thid >= 0) sceKernelStartThread(thid, 0, 0);
    return thid;
}

float playerX = 0, playerZ = 0, playerRot = 0, jumpY = 0;
int health = 100, money = 500, wanted = 0, mission = 0, missionKills = 0;
int inCar = 0, currentCar = 0, weapon = 0, isJumping = 0;

typedef struct { float x, z, rot, speed, health; unsigned int color; } Car;
Car cars[10] = {
    {10, 10, 0, 0, 100, 0xFFFF0000},
    {30, 30, 0, 0, 100, 0xFFFFFF00},
    {-30, 50, 0, 0, 100, 0xFFFFFFFF},
    {-50, -20, 0, 0, 100, 0xFFFF00FF},
    {50, -30, 0, 0, 100, 0xFF0000FF},
    {-10, 60, 0, 0, 100, 0xFFFF8000},
    {70, 20, 0, 0, 100, 0xFF00FF00},
    {-70, 10, 0, 0, 100, 0xFF808080},
    {20, -50, 0, 0, 100, 0xFF800080},
    {-20, -60, 0, 0, 100, 0xFF00FFFF}
};

typedef struct { float x, z, health; int alive, isPolice; } Enemy;
Enemy enemies[12];
Enemy polices[5];

const char* missionNames[6] = {
    "1.Homecoming - Go to Ganton",
    "2.Drive-By - Get in car",
    "3.Escape Police - Lose stars",
    "4.Turf War - Kill 5 enemies",
    "5.Bank Robbery - Go to Bank",
    "6.Final Boss - Go to Beach"
};
float missionTargets[6][2] = {
    {-70, -70}, {30, 30}, {0, 100}, {0, 0}, {30, -30}, {0, 110}
};

typedef struct { float x, y, z; unsigned int color; } Vertex;
Vertex __attribute__((aligned(16))) cubeVerts[36];

void initCube() {
    float v[8][3] = {
        {-0.5f,-0.5f,-0.5f},{0.5f,-0.5f,-0.5f},{0.5f,0.5f,-0.5f},{-0.5f,0.5f,-0.5f},
        {-0.5f,-0.5f,0.5f},{0.5f,-0.5f,0.5f},{0.5f,0.5f,0.5f},{-0.5f,0.5f,0.5f}
    };
    // Corrected winding order for GU_CW front-face culling
    int idx[36] = {
        0,2,1, 0,3,2, // Front (-Z)
        4,5,6, 4,6,7, // Back (+Z)
        0,5,4, 0,1,5, // Bottom (-Y)
        2,7,6, 2,3,7, // Top (+Y)
        0,7,3, 0,4,7, // Left (-X)
        1,6,5, 1,2,6  // Right (+X)
    };
    for(int i = 0; i < 36; i++) {
        cubeVerts[i].x = v[idx[i]][0];
        cubeVerts[i].y = v[idx[i]][1];
        cubeVerts[i].z = v[idx[i]][2];
        cubeVerts[i].color = 0xFFFFFFFF;
    }
    sceKernelDcacheWritebackAll();
}

void drawCube(float x, float y, float z, float rotY, float w, float h, float d, unsigned int color) {
    ScePspFVector3 pos = {x, y, z};
    ScePspFVector3 scale = {w, h, d};
    sceGumPushMatrix();
    sceGumTranslate(&pos);
    if (rotY != 0.0f) sceGumRotateY(rotY);
    sceGumScale(&scale);
    sceGuColor(color);
    // Removed GU_COLOR_8888 so sceGuColor() actually tints the cube
    sceGumDrawArray(GU_TRIANGLES, GU_VERTEX_32BITF | GU_TRANSFORM_3D, 36, 0, cubeVerts);
    sceGumPopMatrix();
}

void drawCity() {
    drawCube(0, -0.5f, 0, 0, 220, 1, 220, 0xFF30B030);
    drawCube(0, 0, 110, 0, 220, 0.6f, 30, 0xFFFFFF80);
    for(int i = -6; i < 7; i++) {
        drawCube(i*18, 0.05f, 0, 0, 5, 0.1f, 220, 0xFF202020);
        drawCube(0, 0.05f, i*18, 0, 220, 0.1f, 5, 0xFF202020);
    }
    unsigned int cols[4] = {0xFF2080FF, 0xFFFF8020, 0xFF20FF80, 0xFFFF20FF};
    for(int x = -6; x < 6; x++) {
        for(int z = -6; z < 6; z++) {
            if(x % 2 == 0 || z % 2 == 0) continue;
            float bx = x * 18, bz = z * 18;
            float dx = bx - playerX, dz = bz - playerZ;
            if(dx*dx + dz*dz > 150*150) continue;
            float h = 3 + abs(x+z) % 5;
            drawCube(bx, h/2, bz, 0, 7, h, 7, cols[(x+z+10)%4]);
            drawCube(bx, h+0.25f, bz, 0, 5, 0.5f, 5, 0xFF0000FF);
        }
    }
    for(int i = 0; i < 25; i++) {
        float tx = -100 + i*8;
        float tz = -80 + (i*13)%160;
        float dx = tx - playerX, dz = tz - playerZ;
        if(dx*dx + dz*dz > 150*150) continue;
        drawCube(tx, 0.75f, tz, 0, 0.4f, 1.5f, 0.4f, 0xFF804020);
        drawCube(tx, 2.5f, tz, 0, 1.8f, 1.8f, 1.8f, 0xFF20C020);
    }
    for(int i = 0; i < 6; i++) drawCube(-70+i*15, 1.5f, -70, 0, 8, 3, 6, 0xFFC0A080);
    drawCube(30, 2, -30, 0, 12, 4, 10, 0xFFFFFF00);
    drawCube(-50, 3, 50, 0, 14, 6, 12, 0xFFFFFFFF);
    drawCube(30, 2, 30, 0, 12, 4, 10, 0xFF00FFFF);
}

void drawPlayer() {
    ScePspFVector3 pos = {playerX, jumpY, playerZ};
    sceGumPushMatrix();
    sceGumTranslate(&pos);
    sceGumRotateY(playerRot);

    drawCube(0, 1.0f, 0, 0, 0.8f, 1.2f, 0.5f, 0xFFFFFFFF);
    drawCube(0, 1.9f, 0, 0, 0.5f, 0.5f, 0.5f, 0xFFC08040);
    drawCube(0, 2.2f, 0, 0, 0.6f, 0.2f, 0.6f, 0xFF000000);
    drawCube(0, 0.3f, 0, 0, 0.7f, 0.7f, 0.4f, 0xFF2020FF);
    if(weapon > 0) drawCube(0.45f, 1.2f, 0.3f, 0, 0.2f, 0.2f, 0.6f, 0xFF101010);

    sceGumPopMatrix();
}

void drawCarObj(Car *c) {
    ScePspFVector3 pos = {c->x, 0, c->z};
    sceGumPushMatrix();
    sceGumTranslate(&pos);
    sceGumRotateY(c->rot);

    drawCube(0, 0.5f, 0, 0, 2.0f, 0.8f, 4.0f, c->color);
    drawCube(0, 1.1f, 0, 0, 1.6f, 0.6f, 2.0f, 0xFF202020);
    drawCube(-1.0f, 0.25f, 1.2f, 0, 0.3f, 0.5f, 0.5f, 0xFF000000);
    drawCube(1.0f, 0.25f, 1.2f, 0, 0.3f, 0.5f, 0.5f, 0xFF000000);
    drawCube(-1.0f, 0.25f, -1.2f, 0, 0.3f, 0.5f, 0.5f, 0xFF000000);
    drawCube(1.0f, 0.25f, -1.2f, 0, 0.3f, 0.5f, 0.5f, 0xFF000000);

    sceGumPopMatrix();
}

void drawEnemy(Enemy *e, unsigned int col) {
    if(!e->alive) return;
    drawCube(e->x, 1.0f, e->z, 0, 0.8f, 1.2f, 0.5f, col);
    drawCube(e->x, 1.9f, e->z, 0, 0.5f, 0.5f, 0.5f, 0xFFC08040);
}

void initEnemies() {
    for(int i = 0; i < 12; i++) {
        enemies[i].x = -50 + rand() % 100;
        enemies[i].z = -50 + rand() % 100;
        enemies[i].health = 60;
        enemies[i].alive = 1;
        enemies[i].isPolice = 0;
    }
    for(int i = 0; i < 5; i++) {
        polices[i].x = 20 + rand() % 40;
        polices[i].z = 20 + rand() % 40;
        polices[i].health = 50;
        polices[i].alive = 1;
        polices[i].isPolice = 1;
    }
}

void checkMission() {
    float tx = missionTargets[mission][0];
    float tz = missionTargets[mission][1];
    float dx = playerX - tx, dz = playerZ - tz;
    float dist = sqrtf(dx*dx + dz*dz);

    switch(mission) {
        case 0: // 1. Homecoming - Go to Ganton
            if(dist < 10.0f) { money += 200; mission++; }
            break;
        case 1: // 2. Drive-By - Get in car and drive to target
            if(inCar && dist < 10.0f) { money += 300; mission++; wanted = 2; }
            break;
        case 2: // 3. Escape Police - Lose stars
            if(wanted == 0) { money += 400; mission++; }
            break;
        case 3: // 4. Turf War - Kill 5 enemies
            if(missionKills >= 5) { money += 500; mission++; }
            break;
        case 4: // 5. Bank Robbery - Go to Bank
            if(dist < 10.0f) { money += 1000; mission++; wanted = 3; }
            break;
        case 5: // 6. Final Boss - Go to Beach
            if(dist < 10.0f) { money += 2000; }
            break;
    }
}

int main() {
    SetupCallbacks();
    pspDebugScreenInit();
    sceCtrlSetSamplingCycle(0);
    sceCtrlSetSamplingMode(PSP_CTRL_MODE_ANALOG);
    initCube();
    srand(12345);
    initEnemies();

    sceGuInit();
    sceGuStart(GU_DIRECT, gulist);
    sceGuDrawBuffer(GU_PSM_8888, (void*)0, 512);
    sceGuDispBuffer(480, 272, (void*)0x88000, 512);
    sceGuDepthBuffer((void*)0x110000, 512);
    sceGuOffset(2048 - 240, 2048 - 136);
    sceGuViewport(2048, 2048, 480, 272);
    sceGuDepthRange(65535, 0);
    sceGuScissor(0, 0, 480, 272);
    sceGuEnable(GU_SCISSOR_TEST);
    sceGuDepthFunc(GU_GEQUAL);
    sceGuEnable(GU_DEPTH_TEST);
    sceGuFrontFace(GU_CW);
    sceGuShadeModel(GU_FLAT);
    sceGuEnable(GU_CULL_FACE);
    sceGuFinish();
    sceGuSync(0, 0);
    sceDisplayWaitVblankStart();
    sceGuDisplay(GU_TRUE);

    SceCtrlData pad, oldPad;
    sceCtrlReadBufferPositive(&oldPad, 1);

    int damageCooldown = 0;

    while(1) {
        sceCtrlReadBufferPositive(&pad, 1);
        int pressed = pad.Buttons & ~oldPad.Buttons;
        oldPad = pad;

        if(damageCooldown > 0) damageCooldown--;

        float ax = (pad.Lx - 128) / 128.0f;
        float ay = (pad.Ly - 128) / 128.0f;
        if(fabsf(ax) < 0.2f) ax = 0;
        if(fabsf(ay) < 0.2f) ay = 0;

        if(!inCar) {
            playerX += ax * 0.18f;
            playerZ += ay * 0.18f;
            if(ax != 0 || ay != 0) playerRot = atan2f(ax, ay);

            if((pressed & PSP_CTRL_CROSS) && !isJumping && jumpY == 0) {
                isJumping = 1;
            }
            if(isJumping) {
                jumpY += 0.15f;
                if(jumpY >= 1.5f) isJumping = 0;
            } else if(jumpY > 0) {
                jumpY -= 0.15f;
                if(jumpY < 0) jumpY = 0;
            }

            if(pressed & PSP_CTRL_SQUARE) {
                float range = (weapon == 0) ? 3.0f : (weapon == 1 ? 10.0f : 18.0f);
                int dmg = (weapon == 0) ? 20 : (weapon == 1 ? 35 : 60);

                for(int i = 0; i < 12; i++) {
                    if(enemies[i].alive) {
                        float dx = enemies[i].x - playerX;
                        float dz = enemies[i].z - playerZ;
                        if(sqrtf(dx*dx + dz*dz) < range) {
                            enemies[i].health -= dmg;
                            if(enemies[i].health <= 0) {
                                enemies[i].alive = 0;
                                money += 100;
                                missionKills++;
                            }
                        }
                    }
                }
                for(int i = 0; i < 5; i++) {
                    if(polices[i].alive) {
                        float dx = polices[i].x - playerX;
                        float dz = polices[i].z - playerZ;
                        if(sqrtf(dx*dx + dz*dz) < range) {
                            polices[i].health -= dmg;
                            if(polices[i].health <= 0) {
                                polices[i].alive = 0;
                                if(wanted < 5) wanted++;
                            }
                        }
                    }
                }
                if(weapon > 0 && wanted < 5) wanted++;
            }

            if(pressed & PSP_CTRL_RTRIGGER) {
                for(int i = 0; i < 10; i++) {
                    float dx = cars[i].x - playerX;
                    float dz = cars[i].z - playerZ;
                    if(sqrtf(dx*dx + dz*dz) < 3.5f) {
                        inCar = 1;
                        currentCar = i;
                        break;
                    }
                }
            }
            if(pressed & PSP_CTRL_TRIANGLE) {
                weapon = (weapon + 1) % 3;
            }
        } else {
            Car *c = &cars[currentCar];
            if(pad.Buttons & PSP_CTRL_UP) c->speed += 0.04f;
            if(pad.Buttons & PSP_CTRL_DOWN) c->speed -= 0.04f;
            if(pad.Buttons & PSP_CTRL_LEFT) c->rot += 0.05f;
            if(pad.Buttons & PSP_CTRL_RIGHT) c->rot -= 0.05f;

            if(ay < -0.2f) c->speed += 0.04f * (-ay);
            if(ay > 0.2f) c->speed -= 0.04f * ay;
            if(ax < -0.2f) c->rot += 0.05f * (-ax);
            if(ax > 0.2f) c->rot -= 0.05f * ax;

            if(c->speed > 1.2f) c->speed = 1.2f;
            if(c->speed < -0.6f) c->speed = -0.6f;
            c->speed *= 0.96f;

            c->x += sinf(c->rot) * c->speed;
            c->z += cosf(c->rot) * c->speed;
            playerX = c->x;
            playerZ = c->z;

            if(pressed & PSP_CTRL_RTRIGGER) {
                inCar = 0;
                playerX = c->x + cosf(c->rot) * 2.5f;
                playerZ = c->z - sinf(c->rot) * 2.5f;
            }
            if(pressed & PSP_CTRL_SQUARE) {
                for(int i = 0; i < 12; i++) {
                    if(enemies[i].alive) {
                        float dx = enemies[i].x - playerX;
                        float dz = enemies[i].z - playerZ;
                        if(sqrtf(dx*dx + dz*dz) < 12.0f) {
                            enemies[i].health -= 35;
                            if(enemies[i].health <= 0) {
                                enemies[i].alive = 0;
                                money += 100;
                                missionKills++;
                            }
                        }
                    }
                }
                if(wanted < 5) wanted++;
            }
        }

        // World bounds clamping
        if(playerX < -105) playerX = -105;
        if(playerX > 105) playerX = 105;
        if(playerZ < -105) playerZ = -105;
        if(playerZ > 120) playerZ = 120;

        // Enemy AI
        for(int i = 0; i < 12; i++) {
            if(!enemies[i].alive) continue;
            float dx = playerX - enemies[i].x;
            float dz = playerZ - enemies[i].z;
            float d = sqrtf(dx*dx + dz*dz);
            if(d < 20.0f && d > 1.5f) {
                enemies[i].x += (dx/d) * 0.05f;
                enemies[i].z += (dz/d) * 0.05f;
            }
            if(d < 1.5f && damageCooldown == 0 && !inCar) {
                health -= 10;
                damageCooldown = 30; // 0.5 sec invulnerability frames
            }
        }

        // Police AI
        if(wanted > 0) {
            for(int i = 0; i < 5; i++) {
                if(!polices[i].alive) continue;
                float dx = playerX - polices[i].x;
                float dz = playerZ - polices[i].z;
                float d = sqrtf(dx*dx + dz*dz);
                if(d > 1.5f) {
                    polices[i].x += (dx/d) * 0.08f * (1.0f + wanted * 0.2f);
                    polices[i].z += (dz/d) * 0.08f * (1.0f + wanted * 0.2f);
                }
                if(d < 1.5f && damageCooldown == 0 && !inCar) {
                    health -= 15;
                    damageCooldown = 30;
                }
            }
        }

        if(health <= 0) {
            health = 100;
            money = money > 100 ? money - 100 : 0;
            wanted = 0;
            inCar = 0;
            playerX = 0;
            playerZ = 0;
        }
        if(wanted > 0 && rand() % 600 == 0) wanted--;

        checkMission();

        // Render Frame
        sceGuStart(GU_DIRECT, gulist);
        sceGuClearColor(0xFFFF8000);
        sceGuClearDepth(0);
        sceGuClear(GU_COLOR_BUFFER_BIT | GU_DEPTH_BUFFER_BIT);

        sceGumMatrixMode(GU_PROJECTION);
        sceGumLoadIdentity();
        sceGumPerspective(75.0f, 16.0f/9.0f, 0.5f, 250.0f);

        sceGumMatrixMode(GU_VIEW);
        sceGumLoadIdentity();
        ScePspFVector3 eye, center, up;
        if(inCar) {
            eye.x = playerX - sinf(cars[currentCar].rot) * 8.0f;
            eye.y = 5.0f;
            eye.z = playerZ - cosf(cars[currentCar].rot) * 8.0f;
        } else {
            eye.x = playerX;
            eye.y = 5.0f;
            eye.z = playerZ + 8.0f;
        }
        center.x = playerX; center.y = 1.0f; center.z = playerZ;
        up.x = 0; up.y = 1; up.z = 0;
        sceGumLookAt(&eye, &center, &up);

        sceGumMatrixMode(GU_MODEL);
        sceGumLoadIdentity();

        drawCity();
        if(!inCar) drawPlayer();
        for(int i = 0; i < 10; i++) drawCarObj(&cars[i]);
        for(int i = 0; i < 12; i++) drawEnemy(&enemies[i], 0xFF800080);
        for(int i = 0; i < 5; i++) drawEnemy(&polices[i], 0xFF0000FF);

        // Draw mission beacon (except on mission 3 where you just kill 5 enemies)
        if(mission != 2 && mission != 3) {
            drawCube(missionTargets[mission][0], 3, missionTargets[mission][1], 0, 1, 6, 1, 0xFFFFFF00);
        }

        sceGuFinish();
        sceGuSync(0, 0);
        sceDisplayWaitVblankStart();
        void* fb = sceGuSwapBuffers();

        // Point debug text output to the active draw buffer so it doesn't flicker/disappear
        pspDebugScreenSetOffset((int)fb);
        pspDebugScreenSetXY(0, 0);
        pspDebugScreenPrintf("POLYPOID GTA - PSP | HP:%d $%d   \n", health, money);
        pspDebugScreenPrintf("Wanted: ");
        for(int i = 0; i < 5; i++) {
            pspDebugScreenPrintf(i < wanted ? "*" : " ");
        }
        pspDebugScreenPrintf("  Weapon:%s\n", weapon == 0 ? "Fists" : (weapon == 1 ? "Pistol" : "Rifle"));
        pspDebugScreenPrintf("%s          \n", missionNames[mission]);
        if(inCar) pspDebugScreenPrintf("DRIVING - R=Exit []=DriveBy          \n");
        else pspDebugScreenPrintf("ON FOOT - R=Enter X=Jump []=Atk ^=Wpn\n");
        pspDebugScreenPrintf("Kills:%d   \n", missionKills);
    }

    sceKernelExitGame();
    return 0;
}
