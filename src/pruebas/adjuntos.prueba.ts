import { expect } from 'chai';
import { validarArchivo, LIMITE } from '../modulos/adjuntos/validacion.js';
describe('validación de adjuntos',()=>{
  it('acepta firma PDF compatible',()=>expect(()=>validarArchivo('evidencia.pdf','application/pdf',Buffer.from('%PDF-1.7'))).not.to.throw());
  it('rechaza extensión ejecutable',()=>expect(()=>validarArchivo('evidencia.exe','application/pdf',Buffer.from('%PDF-1.7'))).to.throw());
  it('rechaza firma falsa',()=>expect(()=>validarArchivo('evidencia.pdf','application/pdf',Buffer.from('texto'))).to.throw());
  it('rechaza traversal',()=>expect(()=>validarArchivo('../evidencia.pdf','application/pdf',Buffer.from('%PDF-1.7'))).to.throw());
  it('rechaza tamaño superior al límite',()=>expect(()=>validarArchivo('evidencia.pdf','application/pdf',Buffer.alloc(LIMITE+1))).to.throw());
});
