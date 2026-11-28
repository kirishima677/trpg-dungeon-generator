/* xoshiro128** 1.1 core by David Blackman and Sebastiano Vigna (2018).
   Public domain / CC0: https://prng.di.unimi.it/xoshiro128starstar.c
   Standalone vector harness; deliberately independent from the TypeScript code. */
#include <stdint.h>
#include <stdio.h>
#include <inttypes.h>
static uint32_t s[4];
static uint32_t rotl(uint32_t x,int k){return (x<<k)|(x>>(32-k));}
static uint32_t next(void){
 const uint32_t result=rotl(s[1]*5,7)*9;
 const uint32_t t=s[1]<<9;
 s[2]^=s[0];s[3]^=s[1];s[1]^=s[2];s[0]^=s[3];s[2]^=t;s[3]=rotl(s[3],11);
 return result;
}
int main(void){
 const uint32_t seeds[2][4]={{1,2,3,4},{0xffffffff,0x80000000,0x12345678,0xabcdef01}};
 printf("[\n");
 for(int j=0;j<2;j++){
  printf("{\"state\":[");for(int k=0;k<4;k++){s[k]=seeds[j][k];printf("%s%"PRIu32,k?",":"",s[k]);}
  printf("],\"outputs\":[");for(int k=0;k<24;k++)printf("%s%"PRIu32,k?",":"",next());printf("]}%s\n",j==0?",":"");
 }printf("]\n");return 0;
}

