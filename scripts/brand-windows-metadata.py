"""Synchronize Windows file metadata after a branding-only bundle change.
Preserves code, manifests, icons and all other resource types.
"""
import ctypes as c
from ctypes import wintypes as w
from pathlib import Path
import struct, sys
k=c.WinDLL('kernel32',use_last_error=True)
k.LoadLibraryExW.argtypes=[w.LPCWSTR,w.HANDLE,w.DWORD];k.LoadLibraryExW.restype=w.HMODULE
k.FindResourceW.argtypes=[w.HMODULE,c.c_void_p,c.c_void_p];k.FindResourceW.restype=c.c_void_p
k.LoadResource.argtypes=[w.HMODULE,c.c_void_p];k.LoadResource.restype=c.c_void_p
k.LockResource.argtypes=[c.c_void_p];k.LockResource.restype=c.c_void_p
k.SizeofResource.argtypes=[w.HMODULE,c.c_void_p];k.SizeofResource.restype=w.DWORD
k.FreeLibrary.argtypes=[w.HMODULE]
k.BeginUpdateResourceW.argtypes=[w.LPCWSTR,w.BOOL];k.BeginUpdateResourceW.restype=w.HANDLE
k.UpdateResourceW.argtypes=[w.HANDLE,c.c_void_p,c.c_void_p,w.WORD,c.c_void_p,w.DWORD];k.UpdateResourceW.restype=w.BOOL
k.EndUpdateResourceW.argtypes=[w.HANDLE,w.BOOL];k.EndUpdateResourceW.restype=w.BOOL
align=lambda x:(x+3)&~3
class Block:
 def __init__(self,key,kind,value,children):self.key,self.kind,self.value,self.children=key,kind,value,children
 def encode(self):
  vlen=len(self.value)//2 if self.kind else len(self.value)
  b=bytearray(struct.pack('<HHH',0,vlen,self.kind)+self.key.encode('utf-16le')+b'\0\0')
  b.extend(b'\0'*(align(len(b))-len(b)));b.extend(self.value)
  for child in self.children:
   b.extend(b'\0'*(align(len(b))-len(b)));b.extend(child.encode())
  struct.pack_into('<H',b,0,len(b));return bytes(b)
def parse(data,off=0):
 length,n,kind=struct.unpack_from('<HHH',data,off);end=off+length;pos=off+6;start=pos
 while data[pos:pos+2]!=b'\0\0':pos+=2
 key=data[start:pos].decode('utf-16le');pos=align(pos+2);size=n*2 if kind else n
 value=data[pos:pos+size];pos=align(pos+size);children=[]
 while pos+6<=end:
  child_size=struct.unpack_from('<H',data,pos)[0]
  if child_size<6 or pos+child_size>end:break
  children.append(parse(data,pos));pos=align(pos+child_size)
 return Block(key,kind,value,children)
p=Path(sys.argv[1]).resolve();handle=k.LoadLibraryExW(str(p),None,2)
if not handle:raise c.WinError(c.get_last_error())
try:
 resource=k.FindResourceW(handle,1,16)
 raw=c.string_at(k.LockResource(k.LoadResource(handle,resource)),k.SizeofResource(handle,resource))
 tree=parse(raw)
finally:k.FreeLibrary(handle)
changed=[]
def rename(block):
 if block.key=='CompanyName':block.value='Playframe\0'.encode('utf-16le');changed.append(block.key)
 for child in block.children:rename(child)
rename(tree)
assert changed==['CompanyName'],changed
payload=tree.encode();assert parse(payload).key=='VS_VERSION_INFO'
update=k.BeginUpdateResourceW(str(p),False)
if not update:raise c.WinError(c.get_last_error())
buffer=c.create_string_buffer(payload)
if not k.UpdateResourceW(update,16,1,0x409,buffer,len(payload)):
 k.EndUpdateResourceW(update,True);raise c.WinError(c.get_last_error())
if not k.EndUpdateResourceW(update,False):raise c.WinError(c.get_last_error())
print('Verified CompanyName resource updated to Playframe; other resources preserved.')
