export function recoveryForBoot(checkpoint,bootId,revision,projectId){
  if(bootId&&checkpoint?.version===1&&checkpoint.bootId&&checkpoint.bootId!==bootId&&
      checkpoint.revision===revision&&checkpoint.state?.projectId===projectId)return checkpoint.state
  return null
}
