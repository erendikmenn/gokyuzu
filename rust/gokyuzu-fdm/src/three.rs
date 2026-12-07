//! The three.js math the flight models use (Vector3, Quaternion, Euler 'YXZ'), with three r187's exact operation order
//! (node_modules/three/src/math/{Vector3,Quaternion,Euler,Matrix4}.js), so results are bit-identical.
//!
//! Every method mirrors the JS method of the same name; chained JS calls are written as consecutive calls.
use crate::jsmath as m;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Vec3 {
    pub x: f64,
    pub y: f64,
    pub z: f64,
}

#[inline]
pub const fn v3(x: f64, y: f64, z: f64) -> Vec3 { Vec3 { x, y, z } }

impl Vec3 {
    pub const ZERO: Vec3 = v3(0.0, 0.0, 0.0);
    #[inline] pub fn set(&mut self, x: f64, y: f64, z: f64) -> &mut Self { self.x = x; self.y = y; self.z = z; self }
    #[inline] pub fn copy(&mut self, v: &Vec3) -> &mut Self { *self = *v; self }
    #[inline] pub fn add(&mut self, v: &Vec3) -> &mut Self { self.x += v.x; self.y += v.y; self.z += v.z; self }
    #[inline] pub fn sub(&mut self, v: &Vec3) -> &mut Self { self.x -= v.x; self.y -= v.y; self.z -= v.z; self }
    #[inline] pub fn add_scaled_vector(&mut self, v: &Vec3, s: f64) -> &mut Self { self.x += v.x * s; self.y += v.y * s; self.z += v.z * s; self }
    #[inline] pub fn multiply_scalar(&mut self, s: f64) -> &mut Self { self.x *= s; self.y *= s; self.z *= s; self }
    #[inline] pub fn divide_scalar(&mut self, s: f64) -> &mut Self { self.multiply_scalar(1.0 / s) }
    #[inline] pub fn dot(&self, v: &Vec3) -> f64 { self.x * v.x + self.y * v.y + self.z * v.z }
    #[inline] pub fn length_sq(&self) -> f64 { self.x * self.x + self.y * self.y + self.z * self.z }
    #[inline] pub fn length(&self) -> f64 { m::sqrt(self.x * self.x + self.y * self.y + self.z * self.z) }
    /// `divideScalar(this.length() || 1)` (a zero or NaN length divides by 1).
    #[inline] pub fn normalize(&mut self) -> &mut Self { let l = self.length(); self.divide_scalar(crate::js::or1(l)) }
    #[inline] pub fn set_length(&mut self, l: f64) -> &mut Self { self.normalize().multiply_scalar(l) }
    #[inline] pub fn lerp_vectors(&mut self, a: &Vec3, b: &Vec3, t: f64) -> &mut Self {
        self.x = a.x + (b.x - a.x) * t; self.y = a.y + (b.y - a.y) * t; self.z = a.z + (b.z - a.z) * t; self
    }
    #[inline] pub fn cross_vectors(&mut self, a: &Vec3, b: &Vec3) -> &mut Self {
        let (ax, ay, az, bx, by, bz) = (a.x, a.y, a.z, b.x, b.y, b.z);
        self.x = ay * bz - az * by; self.y = az * bx - ax * bz; self.z = ax * by - ay * bx; self
    }
    /// Unit quaternion rotation, three r187: t = 2 cross(q.xyz, v); v + w t + cross(q.xyz, t).
    #[inline] pub fn apply_quaternion(&mut self, q: &Quat) -> &mut Self {
        let (vx, vy, vz) = (self.x, self.y, self.z);
        let (qx, qy, qz, qw) = (q.x, q.y, q.z, q.w);
        let tx = 2.0 * (qy * vz - qz * vy);
        let ty = 2.0 * (qz * vx - qx * vz);
        let tz = 2.0 * (qx * vy - qy * vx);
        self.x = vx + qw * tx + qy * tz - qz * ty;
        self.y = vy + qw * ty + qz * tx - qx * tz;
        self.z = vz + qw * tz + qx * ty - qy * tx;
        self
    }
    #[inline] pub fn apply_axis_angle(&mut self, axis: &Vec3, angle: f64) -> &mut Self {
        let mut q = Quat::IDENTITY; q.set_from_axis_angle(axis, angle); self.apply_quaternion(&q)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Quat {
    pub x: f64,
    pub y: f64,
    pub z: f64,
    pub w: f64,
}

impl Default for Quat { fn default() -> Self { Quat::IDENTITY } }

impl Quat {
    pub const IDENTITY: Quat = Quat { x: 0.0, y: 0.0, z: 0.0, w: 1.0 };
    #[inline] pub fn set(&mut self, x: f64, y: f64, z: f64, w: f64) -> &mut Self { self.x = x; self.y = y; self.z = z; self.w = w; self }
    #[inline] pub fn copy(&mut self, q: &Quat) -> &mut Self { *self = *q; self }
    /// Euler order 'YXZ' (the only order the flight models use).
    pub fn set_from_euler_yxz(&mut self, x: f64, y: f64, z: f64) -> &mut Self {
        let c1 = m::cos(x / 2.0); let c2 = m::cos(y / 2.0); let c3 = m::cos(z / 2.0);
        let s1 = m::sin(x / 2.0); let s2 = m::sin(y / 2.0); let s3 = m::sin(z / 2.0);
        self.x = s1 * c2 * c3 + c1 * s2 * s3;
        self.y = c1 * s2 * c3 - s1 * c2 * s3;
        self.z = c1 * c2 * s3 - s1 * s2 * c3;
        self.w = c1 * c2 * c3 + s1 * s2 * s3;
        self
    }
    pub fn set_from_axis_angle(&mut self, axis: &Vec3, angle: f64) -> &mut Self {
        let half = angle / 2.0; let s = m::sin(half);
        self.x = axis.x * s; self.y = axis.y * s; self.z = axis.z * s; self.w = m::cos(half);
        self
    }
    /// invert() = conjugate() (`*= -1`).
    #[inline] pub fn invert(&mut self) -> &mut Self { self.x *= -1.0; self.y *= -1.0; self.z *= -1.0; self }
    #[inline] pub fn dot(&self, q: &Quat) -> f64 { self.x * q.x + self.y * q.y + self.z * q.z + self.w * q.w }
    #[inline] pub fn length(&self) -> f64 { m::sqrt(self.x * self.x + self.y * self.y + self.z * self.z + self.w * self.w) }
    pub fn normalize(&mut self) -> &mut Self {
        let mut l = self.length();
        if l == 0.0 { self.x = 0.0; self.y = 0.0; self.z = 0.0; self.w = 1.0; }
        else { l = 1.0 / l; self.x = self.x * l; self.y = self.y * l; self.z = self.z * l; self.w = self.w * l; }
        self
    }
    /// this = this × q (multiplyQuaternions(this, q)).
    #[inline] pub fn multiply(&mut self, q: &Quat) -> &mut Self { let a = *self; self.multiply_quaternions(&a, q) }
    /// this = q × this.
    #[inline] pub fn premultiply(&mut self, q: &Quat) -> &mut Self { let b = *self; self.multiply_quaternions(q, &b) }
    pub fn multiply_quaternions(&mut self, a: &Quat, b: &Quat) -> &mut Self {
        let (qax, qay, qaz, qaw) = (a.x, a.y, a.z, a.w);
        let (qbx, qby, qbz, qbw) = (b.x, b.y, b.z, b.w);
        self.x = qax * qbw + qaw * qbx + qay * qbz - qaz * qby;
        self.y = qay * qbw + qaw * qby + qaz * qbx - qax * qbz;
        self.z = qaz * qbw + qaw * qbz + qax * qby - qay * qbx;
        self.w = qaw * qbw - qax * qbx - qay * qby - qaz * qbz;
        self
    }
    pub fn slerp(&mut self, qb: &Quat, t: f64) -> &mut Self {
        let (mut x, mut y, mut z, mut w) = (qb.x, qb.y, qb.z, qb.w);
        let mut dot = self.dot(qb);
        if dot < 0.0 { x = -x; y = -y; z = -z; w = -w; dot = -dot; }
        let mut s = 1.0 - t;
        let mut t = t;
        if dot < 0.9995 {
            let theta = m::acos(dot);
            let sin = m::sin(theta);
            s = m::sin(s * theta) / sin;
            t = m::sin(t * theta) / sin;
            self.x = self.x * s + x * t; self.y = self.y * s + y * t; self.z = self.z * s + z * t; self.w = self.w * s + w * t;
        } else {
            self.x = self.x * s + x * t; self.y = self.y * s + y * t; self.z = self.z * s + z * t; self.w = self.w * s + w * t;
            self.normalize();
        }
        self
    }
    #[inline] pub fn slerp_quaternions(&mut self, qa: &Quat, qb: &Quat, t: f64) -> &mut Self { self.copy(qa).slerp(qb, t) }
}

/// Euler angles, order 'YXZ'.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct EulerYXZ {
    pub x: f64,
    pub y: f64,
    pub z: f64,
}

#[inline]
fn clamp3(v: f64, min: f64, max: f64) -> f64 { m::max2(min, m::min2(max, v)) }

impl EulerYXZ {
    /// Euler.setFromQuaternion(q, 'YXZ'): Matrix4.makeRotationFromQuaternion (compose with scale 1), then
    /// setFromRotationMatrix.
    pub fn from_quaternion(q: &Quat) -> EulerYXZ {
        let (x, y, z, w) = (q.x, q.y, q.z, q.w);
        let (x2, y2, z2) = (x + x, y + y, z + z);
        let (xx, xy, xz) = (x * x2, x * y2, x * z2);
        let (yy, yz, zz) = (y * y2, y * z2, z * z2);
        let (wx, wy, wz) = (w * x2, w * y2, w * z2);
        // te[] (column major) * scale 1
        let m11 = (1.0 - (yy + zz)) * 1.0;
        let m21 = (xy + wz) * 1.0;
        let m31 = (xz - wy) * 1.0;
        let m22 = (1.0 - (xx + zz)) * 1.0;
        let m13 = (xz + wy) * 1.0;
        let m23 = (yz - wx) * 1.0;
        let m33 = (1.0 - (xx + yy)) * 1.0;
        let ex = m::asin(-clamp3(m23, -1.0, 1.0));
        let (ey, ez);
        if m::abs(m23) < 0.9999999 { ey = m::atan2(m13, m33); ez = m::atan2(m21, m22); }
        else { ey = m::atan2(-m31, m11); ez = 0.0; }
        EulerYXZ { x: ex, y: ey, z: ez }
    }
}
