import { describe,it } from 'mocha';
import { expect } from 'chai';
import express from 'express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { configuracionDto, rutasConfiguraciones } from '../modulos/configuraciones/rutas.js';
import { manejarErrores } from '../compartido/intermediarios/errores.js';
describe('Configuraciones del sistema',()=>{
  const datos={mensaje_bienvenida:'Bienvenido',intervalo_notificaciones:60};
  it('acepta preferencias válidas',()=>expect(configuracionDto.safeParse(datos).success).to.equal(true));
  it('rechaza intervalos inválidos y mensajes vacíos',()=>{
    for(const intervalo_notificaciones of [0,29,301,30.5]) expect(configuracionDto.safeParse({...datos,intervalo_notificaciones}).success).to.equal(false);
    expect(configuracionDto.safeParse({...datos,mensaje_bienvenida:'   '}).success).to.equal(false);
  });
  it('rechaza alterar reglas críticas o guardar claves arbitrarias',()=>expect(configuracionDto.safeParse({...datos,maximo_prestamos:5}).success).to.equal(false));
  it('impide escritura a operadores',async()=>{
    const aplicacion=express(); aplicacion.use(express.json());
    aplicacion.use('/api/configuraciones',rutasConfiguraciones({} as DataSource,(req,_res,next)=>{req.identidad={id_usuario:1,correo:'test@example.com',roles:['OPERATOR']};next();}));
    aplicacion.use(manejarErrores);
    expect((await request(aplicacion).put('/api/configuraciones').set('X-Atlas-Contrato', 'legacy').send(datos)).status).to.equal(403);
  });
});
